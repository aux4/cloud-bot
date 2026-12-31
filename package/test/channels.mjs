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
test("the host pins provider packages and owns only shared VM settings", () => {
  const spec = JSON.parse(readFileSync(new URL("../config.spec.yaml", import.meta.url)));
  const pkg = JSON.parse(readFileSync(new URL("../.aux4", import.meta.url)));
  assert.equal(spec.cloud?.webhooks, undefined);
  assert.equal(spec.cloud?.botProviders, undefined);
  for (const name of ["bot-slack","bot-meta"]) {
    const ref=pkg.dependencies.find(d=>d.startsWith("aux4/"+name+"@"));
    assert.match(ref.split("@")[1],/^[0-9]+[.][0-9]+[.][0-9]+$/);
  }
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
