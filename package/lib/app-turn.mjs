// The bridge authenticates the turn. The agent chooses the operation and Chat
// resolves its own room, sender and delivery destination from that turn.
import {pathToFileURL} from 'node:url';

export async function forwardAppRequest(input, callback, transport=fetch) {
  const {conversationId,messageId,appGrant,operation}=input;
  if (!/^[a-f0-9-]{36}$/.test(conversationId) || !/^message-[a-f0-9]{64}$/.test(messageId)
      || !/^[a-f0-9]{64}$/.test(appGrant)) throw Error('Invalid turn');
  // An older agent can finish its own turn during a rolling upgrade.
  if (operation===undefined) return {handled:false};
  if (!['context','claim','result'].includes(operation)) throw Error('Unknown operation');
  const body={status:'app-request',conversationId,messageId,callbackCapability:appGrant,operation};
  if (operation==='result') {
    if (typeof input.reply!=='string' || !input.reply.trim() || input.reply.length>16000
        || input.share===true || (input.appId!=null && !/^app_[a-f0-9-]{36}$/.test(input.appId))) throw Error('Invalid receipt');
    Object.assign(body,{reply:input.reply,...(input.appId ? {appId:input.appId} : {})});
  }
  const url=new URL(callback);
  if (url.protocol!=='https:' || url.username || url.password) throw Error('Invalid destination');
  const response=await transport(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(55000),
    headers:{'content-type':'application/json'},body:JSON.stringify(body)});
  if (!response.ok) throw Error('Callback failed');
  const result=await response.json();
  if (result?.accepted!==true) throw Error('Turn unavailable');
  if (operation==='context') result.messagePostUrl=new URL('bot-message',url).href;
  return result;
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  try {
    let raw='';
    for await (const chunk of process.stdin) {
      raw+=chunk;
      if (Buffer.byteLength(raw)>100000) throw Error('Request too large');
    }
    const appTurn=await forwardAppRequest(JSON.parse(raw),process.env.CHAT_BOT_CALLBACK_URL);
    console.log(JSON.stringify({appTurn}));
  } catch { console.error('Could not confirm the chat app operation');process.exitCode=1; }
}
