# Check the account that opened the chat

[0152](0152-check-conversation-before-voice.md) checks the owner of a saved conversation. A new chat has no ID. Another tab can change the signed-in account without changing the agent, even between microphone activation and the first utterance.

Reuse the account digest behind [0151](0151-remember-voice-notice.md). The rendered workspace sends it as X-Chat-Account on every voice token request and when creating a conversation for the first written or spoken message. The server checks against the current session before contacting the speech provider or inserting the conversation. Reject a mismatch with HTTP 409 and never replay the message. A token request without the digest must also fail. Existing non-workspace clients can still create conversations without that header.

The digest is a stale-page check. Only the authenticated session selects the owner and role. Keep origin and conversation ownership checks on all existing routes and remount the workspace if a refresh changes the account.
