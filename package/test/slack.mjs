import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { deliver, conversation } from "../lib/channel.mjs";

const config = (appId) =>
  JSON.stringify({
    workspace: "T111",
    appId,
    agent: "agent-pete",
    installationToken: "xoxb-example",
    signingSecret: "fixture",
    allowedUsers: ["U1"],
  });
const env = { SLACK_APP_A11: config("A11"), SLACK_APP_A22: config("A22") };
const event = (id) => ({ rawBody: JSON.stringify({ api_app_id: id }), pathParameters: { bot: "untrusted" } });
test("selects isolated Slack installations and queues and removes credentials", async () => {
  for (const id of ["A11", "A22"]) {
    let file;
    const calls = [];
    await deliver(event(id), env, async (args, input, childEnv) => {
      assert.deepEqual(childEnv, {});
      assert(!JSON.stringify(args).includes("xoxb-example"));
      const bot = JSON.parse(args[args.indexOf("--bots") + 1])[id];
      assert.equal(bot.channel, "slack");
      assert.deepEqual(bot.allowedUsers, ["U1"]);
      file = bot.credentialsFile;
      assert.equal(fs.statSync(file).mode & 0o777, 0o600);
      assert.equal(fs.readFileSync(file, "utf8"), config(id));
      assert.equal(JSON.parse(args[args.indexOf("--queue") + 1]).name, "slack_" + id);
      calls.push(args[1]);
      if (args[1] === "ingest") assert.equal(JSON.parse(input).pathParameters.bot, id);
      return '{"statusCode":200,"enqueued":1}';
    });
    assert.deepEqual(calls, ["ingest", "retry-work"]);
    assert(!fs.existsSync(file));
  }
  assert.notEqual(conversation({ AUX4BOT_BOT: "A11" }), conversation({ AUX4BOT_BOT: "A22" }));
});
test("fails closed for unknown apps, invalid bindings and unsigned events", async () => {
  await assert.rejects(deliver(event("A33"), env));
  await assert.rejects(deliver(event("A11"), { SLACK_APP_A11: config("A22") }));
  await assert.rejects(
    deliver(event("A11"), env, async (args) => {
      assert.equal(args[1], "ingest");
      return '{"statusCode":401}';
    }),
    /rejected/,
  );
});

test("two concurrent deliveries redeem separate grants with no provider credentials on the parent", async (t) => {
  const vm = {
    CLOUD_SYNC_TOKEN: "machine",
    AUX4_CLOUD_SCOPE: "org",
    AUX4_CLOUD_API_URL: "https://dev.api.aux4.cloud",
  };
  const reports = [];
  const tickets = new Map([
    ["a".repeat(64), "A11"],
    ["b".repeat(64), "A22"],
  ]);
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "https://dev.api.aux4.cloud/v1/org/bot-delivery");
    assert.equal(options.headers["X-Api-Key"], "machine");
    const { ticket, digest, report } = JSON.parse(options.body);
    assert.match(digest, /^[0-9a-f]{64}$/);
    const id = tickets.get(ticket);
    if (report) reports.push([id, report]);
    return Response.json(
      report
        ? { ok: true }
        : { runtime: { ...JSON.parse(config(id)), agent: id === "A11" ? "pete" : "alice" } },
    );
  });
  await Promise.all(
    [...tickets].map(async ([ticket, id]) => {
      await deliver({ ...event(id), ticket }, vm, async (args, input, child) => {
        assert(!input.includes(ticket));
        assert(!JSON.stringify(child).includes("xoxb"));
        const route = JSON.parse(args[args.indexOf("--bots") + 1])[id];
        assert.equal(JSON.parse(fs.readFileSync(route.credentialsFile)).appId, id);
        assert(route.command.endsWith(id === "A11" ? " pete" : " alice"));
        return '{"statusCode":200,"enqueued":1}';
      });
    }),
  );
  assert.deepEqual(reports.sort(), [
    ["A11", "completed"],
    ["A22", "completed"],
  ]);
  await assert.rejects(deliver({ ...event("A22"), ticket: "a".repeat(64) }, vm), /Invalid Slack binding/);
  assert.deepEqual(reports.at(-1), ["A11", "failed"]);
});
