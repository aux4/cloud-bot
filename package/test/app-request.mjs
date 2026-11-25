import test from 'node:test';
import assert from 'node:assert/strict';
import {agentRequest} from '../lib/agent.mjs';
import {forwardAppRequest} from '../lib/app-turn.mjs';

test('Chat turn grants and forwarding are independent of the message wording',async()=>{
  const env={CLOUD_BOT_AGENT_MACHINE:'pete',CLOUD_BOT_RESPONSE_FORMAT:'chat-turn',AUX4BOT_CHANNEL:'chat',
    AUX4BOT_EVENT_ID:'message-'+'0'.repeat(64),AUX4BOT_CHAT_ID:'00000000-0000-4000-8000-000000000000',CHAT_BOT_SIGNING_SECRET:'k'.repeat(32)};
  for(const text of ['Hello','¿Cuánto queda?','I already got them.','Send me that answer.']) {
    const req=agentRequest(text,env);
    assert.equal(req.body.question,text);
    assert.match(req.body.appGrant,/^[0-9a-f]{64}$/);
  }
  const input={operation:'context',conversationId:env.AUX4BOT_CHAT_ID,messageId:env.AUX4BOT_EVENT_ID,appGrant:agentRequest('Hello',env).body.appGrant};
  const out=await forwardAppRequest({...input,room:'untrusted'},'https://example.test/chat',async(_,o)=>{
    const body=JSON.parse(o.body);
    assert.equal(body.status,'app-request');assert.equal(body.room,undefined);assert.equal(body.operation,'context');
    return Response.json({accepted:true,apps:[]});
  });
  assert.deepEqual(out,{accepted:true,apps:[],messagePostUrl:'https://example.test/bot-message'});
});
