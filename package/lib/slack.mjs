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
    child.on("close", (code) => (code === 0 ? resolve(output) : reject(new Error("Slack delivery failed"))));
    child.stdin.on("error", () => {});
    child.stdin.end(input);
  });
}

// A bound command accepts only a Slack-signed event. Neither the URL parameters
// nor the sender gets to choose a credential, machine, database or executable.
export async function deliver(envelope, env = process.env, execute = run, db = "cloud") {
  if (typeof envelope?.rawBody !== "string") throw new Error("Missing Slack body");
  const { api_app_id: id } = JSON.parse(envelope.rawBody);
  if (typeof id !== "string" || !/^A[A-Z0-9]{2,30}$/.test(id)) throw new Error("Missing Slack identity");
  const config = JSON.parse(env["SLACK_APP_" + id] || "null");
  if (
    !config ||
    config.appId !== id ||
    !/^T[A-Z0-9]+$/.test(config.workspace) ||
    !config.installationToken ||
    !config.signingSecret ||
    !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(config.agent)
  ) {
    throw new Error("Invalid Slack binding");
  }
  const childEnv = Object.fromEntries(Object.entries(env).filter(([k]) => !k.startsWith("SLACK_APP_")));
  const dir = await mkdtemp(join(tmpdir(), "slack-bot-"));
  try {
    const credentialsFile = join(dir, "app.json");
    await writeFile(credentialsFile, JSON.stringify(config), { mode: 0o600 });
    const bot = {
      channel: "slack",
      credentialsFile,
      botUserId: config.botUserId,
      allowedUsers: config.allowedUsers,
      command: "node '" + fileURLToPath(new URL("./slack-agent.mjs", import.meta.url)) + "' " + config.agent,
      history: false,
    };
    const queue = { name: "slack_" + id, provider: "repository", db, visibility: 120, maxAttempts: 5 };
    const args = [
      "--channels",
      '["slack"]',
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
      pathParameters: { channel: "slack", bot: id },
    };
    const result = JSON.parse(await execute(["bot", "ingest", ...args], JSON.stringify(event), childEnv));
    if (result.statusCode !== 200) throw new Error("Slack event rejected");
    await execute(["bot", "retry-work", "--expected", String(result.enqueued || 0), ...args], "", childEnv);
    return { ok: true };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export function conversation(env) {
  return (
    "slack-" +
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
    process.stdout.write(JSON.stringify(await deliver(JSON.parse(input))));
  } catch {
    process.stderr.write("Slack delivery could not be processed\n");
    process.exitCode = 1;
  }
}
