import { dispatchAgent } from "./agent.mjs";
import { conversation } from "./slack.mjs";

process.stdin.resume();
try {
  const env = {
    ...process.env,
    CLOUD_BOT_AGENT_MACHINE: process.argv[2],
    CLOUD_BOT_RESPONSE_FORMAT: "chat-turn",
    AUX4BOT_CHAT_ID: conversation(process.env),
  };
  const answer = JSON.parse(await dispatchAgent(process.argv[3] || "", env));
  if (answer.status !== "completed") throw new Error();
  process.stdout.write(answer.reply);
} catch {
  process.stderr.write("Slack agent did not complete\n");
  process.exitCode = 1;
}
