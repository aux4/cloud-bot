// Forward only Chat's turn-scoped authorization to the configured Chat callback.
try {
  let raw='';
  for await (const chunk of process.stdin) {raw+=chunk;if(raw.length>2048)throw Error();}
  const {conversationId,messageId,appGrant}=JSON.parse(raw);
  if(!/^[a-f0-9-]{36}$/.test(conversationId)||!/^message-[a-f0-9]{64}$/.test(messageId)||!/^[a-f0-9]{64}$/.test(appGrant))throw Error();
  const url=new URL(process.env.CHAT_BOT_CALLBACK_URL);
  if(url.protocol!=='https:'||url.username||url.password)throw Error();
  const r=await fetch(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(55000),headers:{'content-type':'application/json'},
    body:JSON.stringify({status:'app-action',conversationId,messageId,callbackCapability:appGrant})});
  const result=await r.json();
  if(!r.ok||!result.accepted||typeof result.handled!=='boolean')throw Error();
  console.log(JSON.stringify({appTurn:{handled:result.handled,reply:String(result.reply||'').slice(0,8500)}}));
} catch {console.error('Could not confirm the chat app operation');process.exitCode=1;}
