#### Description

Receive an asynchronous Slack webhook envelope on stdin. Cloud verifies the signing secret and answers the URL challenge. The bot adapter verifies the original body again before enqueueing a DM or mention. Replies use community/slack.

#### Usage

Bind the Slack webhook preset to `cloud-bot slack` with async delivery and the envelope payload format. The Cloud configuration screen creates this binding. The app ID selects a private SLACK_APP_<appId> binding containing the installed app credentials and agent VM. Do not pass credentials in request parameters.
