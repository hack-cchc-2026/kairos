# Keep voice available during a spoken turn

For [#72](https://github.com/kairos-engineering/bob-platform/issues/72), this supersedes the playback length rule in [0107](0107-one-conversation-for-speech-and-text.md) and the wait in [0150](0150-one-microphone-per-call.md).

The user can wait minutes for a reply. Keep one authenticated chat and one execution at a time. Use the private Eleven Realtime Mini profile for the signed-in role. Keep the calibrated playback, interruptions and privacy settings. Typed turns pause listening.

Send only final user transcripts to the existing chat workflow. Common greetings and short progress questions stay in the call. Queue follow-up requests in memory until the preceding answer reaches the chat. Ending the call drops the queue and stops monitoring. The [admitted turn](0108-admitted-turns-survive-reload.md) continues.

Give Mini the latest activity using the same labels as the chat. Exclude tool arguments, filenames and streamed text. In a conversational pause, invite Mini to explain a useful change in its own words. Mini can stay quiet. Its speech and application messages never run tools or enter the chat.

The server checks ownership and claims each saved reply once. It returns a short extract for Mini to explain. The full answer stays in chat. Clients without realtime support and installations with neither agent configured use Scribe and short speech synthesis. Incomplete or duplicate agent IDs fail closed.
