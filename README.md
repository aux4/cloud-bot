# aux4/cloud-bot

Cloud machine package for the aux4 WhatsApp bot.

- [Package README](./package/README.md)

## Slack bots on one VM

Open the bot VM's **Configuration** tab as the scope owner. Choose **Create Slack bot** or **Connect existing app**. Select the target agent and grant the bot VM permission to invoke its ask command. Choose direct messages, channel mentions or both. Restrict access by Slack member ID unless every member should be able to use the agent.

Supply a Slack app configuration token during setup. Connecting an existing bot also requires its app ID, client ID, client secret and signing secret. Confirm replacement only if you intend to move its current event URL. Cloud reads the cloud.webhooks declaration in config.spec.yaml, registers an asynchronous signed webhook and updates the manifest. Approve the installation on Slack in the same browser tab within ten minutes.

Each app uses its own encrypted secret binding, queue and conversation identifiers. The Slack configuration token is used only during setup. The worker uses aux4/bot-slack and community/slack for text replies. Cloud sends the agent the message and opaque conversation identifiers. It does not forward the Slack token to the agent.
