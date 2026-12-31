#### Description

Receive an asynchronous Slack webhook envelope on stdin. Cloud verifies the signing secret and answers the URL challenge. The bot adapter verifies the original body again before enqueueing a DM or mention. Replies use community/slack.

#### Usage

Bind the Slack webhook preset to `cloud-bot slack` with async delivery and the envelope payload format. The Cloud configuration screen creates this binding. Do not pass credentials in request parameters.

Managed deliveries use a short-lived Cloud ticket bound to this VM and the original body. The worker exchanges it for the selected bot credential and reports success or failure to Cloud. Legacy installations can still use their configured environment bindings.
