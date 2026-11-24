import assert from 'node:assert/strict';
import test from 'node:test';
import { completionWithLink, turnProof } from '../lib/whatsapp-runtime.mjs';
test('only a WhatsApp-authorized request may add an app link to the outgoing text',async()=>{
  const env={CHAT_BOT_SIGNING_SECRET:'test'.repeat(10),WHATSAPP_RUNTIME_BRIDGE_URL:'configured'};
  const conversationId='cafebabe-0000-5000-8000-000000000001', requestId='req:'+'a'.repeat(64);
  const input={status:'completed',conversationId,requestId,reply:'Built your list.',artifacts:[{id:'app'}]};
  let calls=0;const send=async(op,room,request,app)=>{calls++;assert.equal(op,'save');assert.equal(room,conversationId);assert.equal(request,requestId);assert.equal(app.id,'app');return 'Open your app: https://example.test/app';};
  assert.equal((await completionWithLink(input,env,send)).reply,input.reply);
  const done=await completionWithLink({...input,callbackCapability:turnProof(env.CHAT_BOT_SIGNING_SECRET,conversationId,requestId)},env,send);
  assert.match(done.reply,/Built your list.*Open your app/s);assert.equal(calls,1);assert.equal(done.artifacts,undefined);
});
