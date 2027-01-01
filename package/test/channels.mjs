import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { deliver, identity, conversation } from "../lib/channel.mjs";
const messenger = { object: "page", entry: [{ id: "123" }] };
const whatsapp = {
  object: "whatsapp_business_account",
  entry: [{ id: "456", changes: [{ value: { metadata: { phone_number_id: "123" } } }] }],
};
const env = { SLACK_APP_A123: "unrelated" };
for (const channel of ["messenger", "whatsapp"]) {
  env[channel.toUpperCase() + "_APP_123"] = JSON.stringify({
    channel,
    accountId: "123",
    businessId: "456",
    token: "private-" + channel,
    appSecret: "sign",
    agent: channel === "messenger" ? "pete" : "alice",
  });
}
test("the host installs no provider packages and owns only shared VM settings", () => {
  const spec = JSON.parse(readFileSync(new URL("../config.spec.yaml", import.meta.url)));
  const pkg = JSON.parse(readFileSync(new URL("../.aux4", import.meta.url)));
  assert.equal(spec.cloud?.webhooks, undefined);
  assert.equal(spec.cloud?.botProviders, undefined);
  assert.equal(pkg.cloud.machine.tenantCapabilities.packages, true);
  assert.deepEqual(pkg.dependencies.filter(d => d.startsWith("aux4/bot-")), []);
});
test("the same numeric account ID on two platforms has independent agents, tokens and queues", async () => {
  for (const [channel, body] of Object.entries({ whatsapp, messenger })) {
    await deliver(
      { rawBody: JSON.stringify(body) },
      env,
      async (args, data, child) => {
        const bot = JSON.parse(args[args.indexOf("--bots") + 1])["123"];
        assert.equal(bot.channel, channel);
        assert(bot.command.endsWith(channel === "messenger" ? " pete" : " alice"));
        assert.equal(child.BOT_META_TOKEN, "private-" + channel);
        assert.equal(child.SLACK_APP_A123, undefined);
        assert(!JSON.stringify(args).includes("private-"));
        assert.equal(JSON.parse(args[args.indexOf("--queue") + 1]).name, channel + "_123");
        return '{"statusCode":200,"enqueued":1}';
      },
      "cloud",
      channel,
    );
  }
  assert.notEqual(conversation({ AUX4BOT_CHANNEL: "messenger" }), conversation({ AUX4BOT_CHANNEL: "whatsapp" }));
});
test("reject cross-account or cross-platform events before sending to the worker", async () => {
  assert.throws(() => identity("messenger", { object: "page", entry: [{ id: "123" }, { id: "789" }] }));
  assert.throws(() => identity("whatsapp", messenger));
  const other = structuredClone(whatsapp);
  other.entry[0].id = "999";
  await assert.rejects(
    deliver({ rawBody: JSON.stringify(other) }, env, () => assert.fail(), "cloud", "whatsapp"),
    /binding/,
  );
});

test("agent rooms are stable UUIDs isolated by provider, installation, chat and thread", () => {
  const env = { AUX4BOT_CHANNEL: "slack", AUX4BOT_BOT: "A123", AUX4BOT_CHAT_ID: "D234" };
  const id = conversation(env);
  assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(id, conversation({ ...env, AUX4BOT_EVENT_ID: "Ev2" }));
  for (const key of [...Object.keys(env), "AUX4BOT_THREAD_ID"]) {
    assert.notEqual(id, conversation({ ...env, [key]: "other" }));
  }
});

import { channelQuestion } from "../lib/channel-files.mjs";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

for (const channel of ["messenger", "whatsapp"]) {
  test(channel + " private file and reaction context stay scoped", async () => {
    const root = mkdtempSync(join(tmpdir(), "channel-test-"));
    try {
      const path = join(root, channel === "messenger" ? "meta-a8e5.bin" : "123.csv");
      writeFileSync(path, "city,country\nPorto,PT");
      const delivery = {messageId:"current",replyTo:"parent",sender:{id:"a".repeat(64),displayName:"Alex"}};
      const vars = {AUX4BOT_CHANNEL:channel, BOT_FILES_DIR:root, AUX4BOT_FILES:path,
        AUX4BOT_DELIVERY:JSON.stringify(delivery), BOT_REACTIONS:"true"};
      const text = await channelQuestion("Read it",vars);
      assert.ok(text.includes("Porto,PT") && text.includes("Alex") && text.includes("parent"));
      assert.ok(text.includes("[react:like]") && !text.includes(root));
      assert.ok(text.includes("like for thumbs up"));
      const reaction = await channelQuestion("",{...vars,AUX4BOT_FILES:"",AUX4BOT_DELIVERY:JSON.stringify({
        reaction:{messageId:"target",emoji:"👍",action:"add"}
      })});
      assert.ok(reaction.includes("target") && !reaction.includes("[react:like]"));
      await assert.rejects(channelQuestion("Read", {...vars,AUX4BOT_FILES:"/etc/passwd"}));
    } finally { rmSync(root,{recursive:true,force:true}); }
  });
}

test("Chat keeps interactive turns intact while enabling attachment and reaction requests", async () => {
  const env={AUX4BOT_CHANNEL:"chat",AUX4BOT_DELIVERY:JSON.stringify({messageId:"m1"}),BOT_REACTIONS:"true"};
  assert.equal(await channelQuestion("Build a dashboard",env),"Build a dashboard");
  const request=await channelQuestion("React with 👍 and attach query.sql",env);
  assert.ok(request.includes("[react:like]") && request.includes("file:filename.ext"));
});
