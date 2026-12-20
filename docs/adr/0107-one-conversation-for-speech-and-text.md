# Use one conversation for speech and text

_Proposed for [#72](https://github.com/kairos-engineering/bob-platform/issues/72). Supersedes the separate calls in [0050](0050-bob-voice.md), [0097](0097-voice-in-the-workspace-header.md) and [0098](0098-private-voice-per-agent.md)._

A person who asks about an attachment by voice expects KAI or Bob to see the same file as in chat. The separate ElevenLabs agent could answer without reading the file or performing the requested action.

## Decision

Use ElevenLabs for transcription and speech synthesis. Keep the account role, reasoning, tools, delegation and memory in the existing [turn handler](../../src/server/turn.ts). The buyer works with KAI and the supplier works with Bob. A change of input method keeps the conversation ID.

Keep voice in the conversation header as in [0101](0101-voice-in-conversations.md). Replace the standalone trial with a redirect to a new authenticated conversation. The person starts the microphone there or in an existing conversation. A final transcript enters the same submission path as a typed message. Partial speech never starts a turn. Text and files waiting in the composer stay there. The first submission creates the conversation when needed. The existing turn limits, permissions, spending checks, opt-in notes and confirmation rules apply.

Only a completed turn identifies a reply for playback. The server checks ownership and reads the saved assistant message in that conversation. It chooses the voice from the account role. Ending playback or losing audio must never resubmit a turn. A completed action remains visible in chat even if the person ends the call.

## Data and costs

The application saves the transcript and reply as normal chat messages. It does not store microphone audio. ElevenLabs receives microphone audio for transcription and the reply text for synthesis. A reply can quote private material. We do not send the chat history, account notes or attached files as separate context to the speech provider.

Before requesting synthesis, the server claims the saved assistant message in one conditional database update. The timestamp stays with the message for its lifetime. Another request for that reply gets HTTP 409, including after an ambiguous timeout. Replies over 5,000 characters stay available as text. Existing replies start unclaimed. The claim timestamp stays private, and the thread API returns only the fields in the message contract.

The server keeps the API key and issues a single-use transcription token. Speech services have separate billing and retention settings. The existing model spending cap covers the chat engine. Operators must also configure provider limits for speech.
