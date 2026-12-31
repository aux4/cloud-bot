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
test("each declared route is signed and has a corresponding command", () => {
  const spec = JSON.parse(readFileSync(new URL("../config.spec.yaml", import.meta.url)));
  const pkg = JSON.parse(readFileSync(new URL("../.aux4", import.meta.url)));
  assert.deepEqual(
    spec.cloud.webhooks.map((h) => h.name),
    ["slack", "whatsapp", "messenger"],
  );
  for (const h of spec.cloud.webhooks) {
    assert.equal(h.preset, h.name === "slack" ? "slack" : "meta");
    assert.equal(h.payloadFormat, "envelope");
    assert.equal(h.async, true);
    assert(
      pkg.profiles.find((p) => p.name === "cloud-bot").commands.some((c) => "cloud-bot " + c.name === h.command),
    );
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
