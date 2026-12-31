import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

function run(args, input, env) {
  return new Promise((resolve, reject) => {
    const child = spawn("aux4", args, { env, stdio: ["pipe", "pipe", "ignore"], timeout: 240000 });
    let output = "";
    child.stdout.on("data", (data) => {
      output += data;
      if (Buffer.byteLength(output) > 262144) child.kill();
    });
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve(output) : reject(new Error("Channel delivery failed"))));
    child.stdin.on("error", () => {});
    child.stdin.end(input);
  });
}

// Only use signed provider identities to select a VM-owned binding. Never
// accept the channel, agent command or credentials from webhook parameters.
export function identity(channel, body) {
  if (channel === "slack" && typeof body.api_app_id === "string" && /^A[A-Z0-9]{2,30}$/.test(body.api_app_id))
    return body.api_app_id;
  if (!Array.isArray(body.entry) || !body.entry.length) throw new Error("Missing provider identity");
  let ids;
  if (channel === "whatsapp" && body.object === "whatsapp_business_account") {
    ids = body.entry.flatMap((entry) => entry.changes.map((change) => change.value?.metadata?.phone_number_id));
  } else if (channel === "messenger" && body.object === "page") {
    ids = body.entry.map((entry) => entry.id);
  } else throw new Error("Unexpected channel");
  if (new Set(ids).size !== 1 || typeof ids[0] !== "string" || !/^[0-9]{1,32}$/.test(ids[0]))
    throw new Error("Mixed or missing account IDs");
  return ids[0];
}

export async function deliver(envelope, env = process.env, execute = run, db = "cloud", channel = "slack") {
  if (typeof envelope?.rawBody !== "string") throw new Error("Missing provider body");
  const payload = JSON.parse(envelope.rawBody);
  const id = identity(channel, payload);
  const config = JSON.parse(env[channel.toUpperCase() + "_APP_" + id] || "null");
  if (!config || typeof config.agent !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(config.agent))
    throw new Error("Invalid bot binding");
  const childEnv = Object.fromEntries(
    Object.entries(env).filter(([k]) => !/^(SLACK|WHATSAPP|MESSENGER)_APP_/.test(k)),
  );
  if (channel === "slack") {
    if (
      config.appId !== id ||
      !/^T[A-Z0-9]+$/.test(config.workspace) ||
      !config.installationToken ||
      !config.signingSecret
    )
      throw new Error("Invalid Slack binding");
  } else {
    if (
      config.channel !== channel ||
      config.accountId !== id ||
      !config.token ||
      !config.appSecret ||
      (channel === "whatsapp" && payload.entry.some((entry) => entry.id !== config.businessId))
    )
      throw new Error("Invalid Meta binding");
    childEnv.BOT_META_TOKEN = config.token;
    childEnv.BOT_META_SECRET = config.appSecret;
  }
  const dir = channel === "slack" ? await mkdtemp(join(tmpdir(), "slack-bot-")) : null;
  try {
    const credentialsFile = dir && join(dir, "app.json");
    if (dir) await writeFile(credentialsFile, JSON.stringify(config), { mode: 0o600 });
    const bot = {
      channel,
      ...(dir
        ? { credentialsFile, botUserId: config.botUserId, allowedUsers: config.allowedUsers }
        : {
            phoneNumberId: id,
            pageId: id,
            token: "${BOT_META_TOKEN}",
            appSecret: "${BOT_META_SECRET}",
            apiUrl: "https://graph.facebook.com",
          }),
      command: "node '" + fileURLToPath(new URL("./channel-agent.mjs", import.meta.url)) + "' " + config.agent,
      history: false,
    };
    const queue = { name: channel + "_" + id, provider: "repository", db, visibility: 120, maxAttempts: 5 };
    const args = [
      "--channels",
      JSON.stringify([channel]),
      "--bots",
      JSON.stringify({ [id]: bot }),
      "--defaults",
      "{}",
      "--db",
      db,
      "--queue",
      JSON.stringify(queue),
    ];
    const event = {
      method: "POST",
      headers: envelope.headers,
      rawBody: envelope.rawBody,
      pathParameters: { channel, bot: id },
    };
    const result = JSON.parse(await execute(["bot", "ingest", ...args], JSON.stringify(event), childEnv));
    if (result.statusCode !== 200) throw new Error("Channel event rejected");
    await execute(["bot", "retry-work", "--expected", String(result.enqueued || 0), ...args], "", childEnv);
    return { ok: true };
  } finally {
    if (dir) await rm(dir, { recursive: true, force: true });
  }
}

export function conversation(env) {
  return (
    (env.AUX4BOT_CHANNEL || "slack") +
    "-" +
    createHash("sha256")
      .update(JSON.stringify([env.AUX4BOT_BOT, env.AUX4BOT_CHAT_ID, env.AUX4BOT_THREAD_ID || ""]))
      .digest("hex")
      .slice(0, 40)
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.stdin.setEncoding("utf8");
    let input = "";
    for await (const chunk of process.stdin) {
      input += chunk;
      if (Buffer.byteLength(input) > 4194304) throw new Error();
    }
    process.stdout.write(
      JSON.stringify(await deliver(JSON.parse(input), process.env, run, "cloud", process.argv[2])),
    );
  } catch {
    process.stderr.write("Channel delivery could not be processed\n");
    process.exitCode = 1;
  }
}
