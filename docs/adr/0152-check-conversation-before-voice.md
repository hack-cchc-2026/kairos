# Check the conversation before starting voice capture

This extends [0107](0107-one-conversation-for-speech-and-text.md) and uses the ownership rule in [0007](0007-hono-api-inside-nextjs.md) for [#72](https://github.com/kairos-engineering/bob-platform/issues/72).

A tab can outlive its conversation or the account that opened it. A valid role alone let that tab obtain a transcription token and send audio before the first message failed.

For a saved conversation, send its current ID in the X-Voice-Conversation header on the token request. Validate the ID and ownership before contacting ElevenLabs. Keep the same 404 for missing and inaccessible conversations. A new chat has no ID until its first message and still uses the authenticated role check. Every turn and playback request retains its own authorization.

On a 404, offer to open a new chat in a separate tab. Keep the original draft in place. Never move messages, files or spoken instructions to another conversation automatically. Opening an unavailable URL directly still returns to the account's list.
