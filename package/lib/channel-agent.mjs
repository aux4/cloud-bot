import { channelQuestion } from "./channel-files.mjs";
import { createHash } from "node:crypto";
import { dispatchAgent } from "./agent.mjs";
import { conversation } from "./channel.mjs";

process.stdin.resume();
try {
  const env = {
    ...process.env,
    CLOUD_BOT_AGENT_MACHINE: process.argv[2],
    CLOUD_BOT_RESPONSE_FORMAT: "chat-turn",
    AUX4BOT_CHAT_ID: conversation(process.env),
    AUX4BOT_EVENT_ID: createHash("sha256")
      .update(JSON.stringify([process.env.AUX4BOT_CHANNEL, process.env.AUX4BOT_BOT, process.env.AUX4BOT_EVENT_ID]))
      .digest("hex"),
  };
  delete env.BOT_META_SECRET;
  delete env.BOT_META_TOKEN;
  delete env.WHATSAPP_RUNTIME_BRIDGE_URL;
  let question = process.argv[3] || "";
  if (["slack", "whatsapp", "messenger"].includes(env.AUX4BOT_CHANNEL)) {
    question = await channelQuestion(question, env);
    delete env.SLACK_BOT_FILES_DIR;
    delete env.AUX4BOT_FILES;
    delete env.BOT_FILES_DIR;
    delete env.AUX4BOT_DELIVERY;
  }
  const answer = JSON.parse(await dispatchAgent(question, env));
  if (answer.status !== "completed") throw new Error();
  process.stdout.write(answer.reply);
} catch {
  process.stderr.write("Bot agent did not complete\n");
  process.exitCode = 1;
}
