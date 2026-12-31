# aux4/cloud-bot

Cloud machine package for the aux4 WhatsApp bot.

- [Package README](./package/README.md)

## Slack bots on one VM

Open the bot VM's **Configuration** tab as the scope owner. Choose **Create Slack bot** or **Connect existing app**. Select the target agent and grant the bot VM permission to invoke its ask command. Choose direct messages, channel mentions or both. Restrict access by Slack member ID unless every member should be able to use the agent.

Supply a Slack app configuration token during setup. Connecting an existing bot also requires its app ID, client ID, client secret and signing secret. Confirm replacement only if you intend to move its current event URL. Cloud reads the webhook declaration from the installed Slack adapter’s config.spec.yaml, registers an asynchronous signed webhook and updates the manifest. Approve the installation on Slack in the same browser tab within ten minutes.

Each app uses its own encrypted secret binding, queue and conversation identifiers. The Slack configuration token is used only during setup. The worker uses aux4/bot-slack and community/slack for text replies. Cloud sends the agent the message and opaque conversation identifiers. It does not forward the Slack token to the agent.

## Manage multiple bots

Open **Configuration → Bots → Add bot** on the bot VM. Choose Slack, WhatsApp or Messenger and select an active agent VM in your scope. Grant the bot VM permission to run ask on that agent. Several connections can use one agent, and different bots on the same platform can use different agents.

The owner API returns a bots object keyed by webhook ID. Each value includes the display name, channel, agent, status and a credential reference for connected bots. Names can repeat. The connection ID stays the same when you edit the display name or switch agents. Each connection uses a separate queue and conversation ID. Secrets stay in the scope’s secret store.

For WhatsApp, supply a dedicated Meta app, app secret, WhatsApp Business Account ID, phone number ID and access token. For Messenger, use a dedicated Meta app, its app secret, a Facebook Page ID and Page access token. Confirm the callback replacement only if the app can send its messaging events to this VM. Each Meta app supports one account per channel in this setup. Messenger handles incoming text and text replies.

**Remove** disconnects the VM binding and deletes the Cloud webhook. The external app, provider subscriptions and stored secret remain. Update or remove the provider callback if the app will stay in use. Existing legacy WhatsApp and Chat routes remain separate from the managed list.


### Provider settings

The VM supplies the list of bots, the agent selector and connection management. Each pinned adapter dependency supplies its own setup form and webhook contract in the cloud.botProviders section of config.spec.yaml. The dashboard embeds the selected section. The package version pins keep the forms aligned with the runtime. Update the provider and pin its released version here before deploying a new bot VM version.
