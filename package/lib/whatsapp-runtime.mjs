import { createHmac, timingSafeEqual } from 'node:crypto';
export function turnProof(secret,conversationId,requestId) {
  return createHmac('sha256',secret).update(JSON.stringify(['whatsapp-app',conversationId,requestId])).digest('hex');
}
export async function bridge(op,room,request,artifact,env=process.env) {
  const endpoint=new URL(env.WHATSAPP_RUNTIME_BRIDGE_URL);
  if (endpoint.protocol!=='https:' || endpoint.username || endpoint.password || endpoint.pathname!=='/agent-chat/api/apps/chat/whatsapp-event') throw Error('Invalid WhatsApp runtime configuration.');
  const payload=JSON.stringify({op,room,request,...(op==='find'?{title:artifact}:{artifact})}), timestamp=Math.floor(Date.now()/1000);
  const signature=createHmac('sha256',env.CHAT_BOT_SIGNING_SECRET).update(`whatsapp-runtime/v1\n${timestamp}\n${payload}`).digest('hex');
  const res=await fetch(endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(28000),
    headers:{'content-type':'application/json'},body:JSON.stringify({timestamp,payload,signature})});
  if (!res.ok) throw Error('WhatsApp app registration unavailable.');
  const value=await res.json();
  if (value.error) throw Error('WhatsApp app registration unavailable.');
  if (!value.url) return null;
  const url=new URL(value.url);
  if (url.origin!==endpoint.origin || url.username || url.password) throw Error('Invalid runtime link.');
  const mount=value.pair?'/agent-chat':'/cloud-runtime';
  const path=url.pathname===mount+'/auth/signin'?url.searchParams.get('returnTo'):url.pathname;
  const valid=value.pair ? /^\/agent-chat\/apps\/chat\/whatsapp-link\/[a-z0-9.-]+$/ : /^\/cloud-runtime\/apps\/runtime-apps\/view\/app_[a-f0-9-]{36}$/;
  if (!valid.test(path || '')) throw Error('Invalid runtime link.');
  const label=value.pair?'Link your WhatsApp to your aux4 account (valid for 15 minutes):':'Open your app:';
  return label+'\n'+new URL(path,endpoint.origin).href;
}
export async function completionWithLink(input,env,send=bridge) {
  const {callbackCapability,artifacts,...turn}=input;
  if (!env.WHATSAPP_RUNTIME_BRIDGE_URL || !artifacts?.length || turn.status!=='completed') return turn;
  const proof=turnProof(env.CHAT_BOT_SIGNING_SECRET,turn.conversationId,turn.requestId);
  if (!/^[a-f0-9]{64}$/.test(callbackCapability||'') || !timingSafeEqual(Buffer.from(callbackCapability),Buffer.from(proof))) return turn;
  const text=await send('save',turn.conversationId,turn.requestId,artifacts.at(-1),env);
  if (text) turn.reply=[turn.reply?.slice(0,2800),text].filter(Boolean).join('\n\n');
  return turn;
}
