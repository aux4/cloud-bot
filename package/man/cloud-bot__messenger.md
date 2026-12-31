#### Description

Receive a signed messenger event envelope on stdin. Cloud verifies the handshake. The worker verifies the Meta signature and selects the agent, queue and access token for the receiving account. Mixed or unknown account IDs are rejected.

#### Usage

Use **Configuration → Bots → Add bot** to register the webhook for the messenger channel. The bound command is `cloud-bot messenger`. Use one dedicated Meta app for each connection.

Managed deliveries use a short-lived Cloud ticket bound to this VM and the original body. The worker exchanges it for the selected bot credential and reports success or failure to Cloud. Legacy installations can still use their configured environment bindings.
