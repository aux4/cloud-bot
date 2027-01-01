# aux4/cloud-bot

Run bots on one aux4.cloud command machine. The machine declares
`turso:database`, so bot state and the repository-backed queue share its own
Turso database through `db: cloud`.

## Installation

```bash
aux4 aux4 pkger install aux4/cloud-bot
```

For the legacy WhatsApp commands, install `aux4/bot-meta` separately. The `whatsapp` command consumes the platform webhook's raw request envelope on
stdin, performs the bot's own Meta signature check, enqueues new messages, and
drains queued work with bounded retries before returning. Its default brain replies
`you said: <text>`.

Configure the `verifyToken` value when deploying and create the aux4-cloud
scope secret `whatsapp` with `token` and `appSecret` fields. The command uses
the `secret://aux4-cloud/whatsapp/...` references by default. On a VM, assigned
`WHATSAPP_TOKEN` and `WHATSAPP_APP_SECRET` fields are used directly, avoiding a
second secret-provider lookup. Explicit command parameters take precedence.

The platform webhook must pass an envelope containing `method`, `headers`,
`queryStringParameters`, `rawBody`, and `pathParameters` with `channel` and
`bot`. The command is intended to be bound to the platform's asynchronous
webhook runner.

## Inspecting the hosted bot

```bash
aux4 cloud whatsapp-bot cloud-bot status
aux4 cloud whatsapp-bot cloud-bot conversations
aux4 cloud whatsapp-bot cloud-bot messages 19095516812
```

Status shows the database URL and credential length without displaying credentials.
History commands use the same machine database as ingestion and work.

## Calls to other machines

`cloud-bot invoke` uses this machine's identity and explicit outbound command grants.
It is denied by default. For example, after an administrator grants the target's
`read` command:

```bash
aux4 cloud whatsapp-bot cloud-bot invoke --target repository --command read
```

Only commands allowed on both the source policy and target machine can run.

## Generic agent routing

The default command echoes incoming text. Set the bot VM's configuration to select a generic agent:

```yaml
config:
  bot:
    agentMachine: agent-pete
```

The bot reads its machine configuration from `/tmp/config.yaml`. Explicit command parameters and the VM-owned `CLOUD_BOT_AGENT_MACHINE` environment variable take precedence. The selected target must also have an explicit `ask` grant in the bot's machine access settings.

The bot sends an opaque request ID and conversation ID, then waits while the agent completes the turn. Queue visibility is renewed during that wait. The agent sends its result back through authenticated `cloud-bot complete`; it never receives channel credentials or chooses the recipient.

On the agent VM configure `AGENT_CALLBACK_MACHINE=whatsapp-bot` and `AGENT_CALLBACK_COMMAND=cloud-bot complete`. Grant only `ask` from the bot to the agent, and only `cloud-bot/complete` from the agent to the bot. The platform ingress still acknowledges the provider quickly and invokes the bot asynchronously. No child process is detached.

For a synchronous command instead, set `CLOUD_BOT_COMMAND` to a command that prints its reply. Configure either a command or an agent machine. This POC routes text; cross-VM attachments need an explicit shared artifact mechanism.

Use `aux4 cloud-bot work` on the machine to drain queued messages with the
same bot configuration. It returns a retry summary without creating an inbound
message.

The bot requires core queue leasing that distinguishes an empty queue from a
provider failure. Agent conversation history stays enabled and is selected by
the stable opaque conversation ID.

## Worker retries

A delivery passes its new enqueue count to `aux4 bot retry-work`, so an empty
first lease does not strand a new message. Worker failures use bounded backoff
while leases, stored attempt counts and agent/reply deduplication remain active.
Default retry delays are 1, 2, 4, 8 and 15 seconds (six consecutive attempts).
Successful work drains without a backoff delay.

Command flags: `retryAttempts` (6), `retryDelay` (1000 ms), `retryMaxDelay`
(15000 ms), `retryBudget` (240000 ms before starting more attempts), and
`retryMaxMessages` (100). Exhausted limits return an error. In-flight work keeps
its normal timeout; retries do not survive VM/process termination. No daemon,
scheduler or additional credentials are introduced.


The agent receives an optional channel-neutral `sender: { displayName }` alongside its turn. WhatsApp phone numbers, provider IDs, credentials and profile authority flags are not forwarded. The display name does not grant access.

## Cloud Chat participant

The optional `aux4/bot-chat` adapter shares this machine's repository queue and
Turso capability with WhatsApp. Set secret binding `CHAT_BOT_SIGNING_SECRET` and
static `CHAT_BOT_CALLBACK_URL` to the Chat deployment's `/api/apps/chat/bot-event`.
Cloud connects the Chat adapter to an authorized agent using `CHAT_BOT_AGENT`. Manual connections fall back to `bot.agentMachine`.
Bind an asynchronous HMAC platform hook (timestamp header `X-Aux4-Chat-Timestamp`,
signed template `{timestamp}.{body}`) to `cloud-bot chat`. The command pins channel `chat` and bot `chat-bot`. This command re-verifies and ingests the signed envelope, then
awaits the bounded worker in the same invocation. It starts no background process.

A correlated failed agent turn produces a generic visible failure reply. Failed
transcripts, error details and artifacts are omitted from that reply.

Chat sender context carries the authenticated display name and a stable opaque user ID. It grants no roles or permissions and contains no phone number or credential.

Interactive Chat artifacts use `cloud-bot chat-artifact`. The Chat server signs a
bounded request with the existing connection secret after checking room membership
and the stored bot-authored artifact. The bot accepts only action, update and
return operations, validates the UUID conversation, and invokes the configured
agent's fixed `room-artifact` command with the bot machine identity. The wrapper
uses the conversation UUID to isolate each room's artifact catalog and backend
state. The viewer's bearer is removed so creation and subsequent actions use the
same artifact owner. Grant only `cloud-bot/chat-artifact` from Chat to this bot,
and `ask` and `room-artifact` from the bot to its configured agent.
Requests expire after five minutes. Execution is bounded; ambiguous failures are
never retried automatically. See `aux4 cloud-bot chat-artifact --help` and its man
page for the signed envelope and safe result contract.
The command emits `{artifactResult: {code, output}}` so both raw Function URL
responses and legacy Cloud response envelopes preserve the application result.
The agent's `roomArtifactResult` envelope protects arbitrary action state fields
such as `output` and `body` through the inner Cloud transport as well.
Outbound dispatch disables daemon forwarding after removing the caller bearer.

## Slack bots on one VM

Install `aux4/bot-slack` on the VM first.

Open the bot VM's **Configuration** tab as the scope owner. Choose **Create Slack bot** or **Connect existing app**. Select the target agent and grant the bot VM permission to invoke its ask command. Choose direct messages, channel mentions or both. Restrict access by Slack member ID unless every member should be able to use the agent.

Supply a Slack app configuration token during setup. Connecting an existing bot also requires its app ID, client ID, client secret and signing secret. Confirm replacement only if you intend to move its current event URL. Cloud reads the webhook declaration from the installed Slack adapter’s config.spec.yaml, registers an asynchronous signed webhook and updates the manifest. Approve the installation on Slack in the same browser tab within ten minutes.

Each app uses its own encrypted secret binding, queue and conversation identifiers. The Slack configuration token is used only during setup. The worker uses aux4/bot-slack and community/slack for replies. Cloud sends the agent the current message, Slack member ID, available display name and bounded thread context. Each thread has a separate conversation. It does not forward the Slack token to the agent.

### Slack messages and attachments

Install `aux4/bot-slack@0.1.4` or later. Channel mentions can include up to ten earlier messages from the same thread. The current member and quoted members are identified separately. Only permitted users can trigger replies. Slack apps need `users:read` for names, `files:read` to download attachments and `files:write` to share generated files. Reauthorize existing installations before using newly requested permissions. DMs use `im:history`. Channel mentions require access to the conversation and the appropriate channel history scope.

The worker reads up to 48 KiB of UTF-8 content across five attachments from the current message. Files are downloaded into a private directory removed after delivery. Binary formats are reported as unsupported. To send a file, the agent puts the generated content inside a fenced block tagged `file:summary.csv` or a similar filename. The adapter uploads that content to the same conversation and thread, without reading a model-selected path.

## Manage multiple bots

Open **Configuration → Bots → Add bot** on the bot VM. Choose Slack, WhatsApp or Messenger and select an active agent VM in your scope. Grant the bot VM permission to run ask on that agent. Several connections can use one agent, and different bots on the same platform can use different agents.

The owner API returns a bots object keyed by webhook ID. Each value includes the display name, channel, agent, status and a credential reference for connected bots. Names can repeat. The connection ID stays the same when you edit the display name or switch agents. Each connection uses a separate queue and conversation ID. Secrets stay in the scope’s secret store.

For WhatsApp, supply a dedicated Meta app, app secret, WhatsApp Business Account ID, phone number ID and access token. For Messenger, use a dedicated Meta app, its app secret, a Facebook Page ID and Page access token. Confirm the callback replacement only if the app can send its messaging events to this VM. Each Meta app supports one account per channel in this setup. Messenger handles incoming text and text replies.

**Remove** disconnects the VM binding and deletes the Cloud webhook. Cloud can delete the dedicated secret and remove a matching provider callback. The external app remains installed. Existing legacy WhatsApp and Chat routes remain separate from the managed list.


### Provider settings

The host installs no channel adapters. In **Configuration → Packages**, install `aux4/bot-slack` for Slack, `aux4/bot-meta` for WhatsApp and Messenger, or `aux4/bot-chat` for the chat runtime. After the VM rebuilds, **Add bot** offers only the forms declared by installed adapters in `cloud.botProviders` in their released `config.spec.yaml`. Chat has no managed setup form. Remove connections before uninstalling their adapter.

When upgrading a VM that bundled adapters, include the adapters you use explicitly in the same deployment. For example, a Slack VM needs `aux4/cloud-bot` and `aux4/bot-slack`.

### Managed delivery security

New managed connections use a one-use ticket for each verified delivery. Cloud checks the VM identity and raw body before releasing the selected runtime. The parent no longer needs the full set of managed tokens. Legacy environment bindings keep their original behavior. Reconnect those bots to migrate and remove obsolete bindings.

Use **Test** to check the provider identity, **Edit** to rotate the access token or change agent and limits, and **Disable** to pause deliveries. Each bot defaults to 30 deliveries per minute. The optional monthly compute limit reserves a full bot VM timeout per admission. Agent and model charges are separate. An explicit ask grant applies to the VM and remains after removing a bot.

New VMs default to `bots`. Existing deployments can keep the name `whatsapp-bot`.

Managed channels derive a stable agent room UUID from the platform, bot ID, conversation and thread. Messages to separate bots use separate rooms even when the same agent answers both.

### Cross-channel delivery

With aux4/bot 0.2.17, install aux4/bot-slack 0.1.5 or aux4/bot-meta 0.1.29 separately as needed. The worker passes a participant label, scoped ID and available reply metadata to the selected agent. Meta quoted-message IDs identify the parent without fetching its contents. Private, per-delivery storage is removed after processing. Across up to five attachments, the agent receives 48 KiB of UTF-8 text. Binary files are marked unsupported. Generated text documents use the same file fences as Slack.

Choose Send and receive reactions during provider setup to enable reaction events and user-requested reactions. Existing connections retain their settings. Slack requires approval for reactions:read and reactions:write. Messenger requires the Page message_reactions subscription.

For a manually configured Slack or WhatsApp binding, enable both `reactions` and `progressReactions` with aux4/bot 0.2.18 or newer for 👀 while working and ✅ after delivery. Managed setup enables requested reactions only. Messenger has no equivalent status pair.

Chat uses aux4/bot-chat 0.1.9 or newer and the structured reply mode of aux4/bot 0.2.19. Signed inline files are staged in a private temporary directory for the duration of the worker invocation. Interactive Chat turns keep their canonical reply and artifact correlation.
