# Give voice the open tender

For [#72](https://github.com/kairos-engineering/bob-platform/issues/72), extend [0178](0178-voice-during-a-turn.md). Mini could hear a question about an existing tender before it had received any information about the open chat.

On connection, send a contextual update with the available tender name, buyer, current step and next action. Send changes during the call. KAI uses the buyer’s draft and identifies a registered prior code separately, using its catalog title when available. A draft can have a registered code before it has a general section. Bob uses the published tender of the selected offer. Each agent can answer in its own words. The same chat still handles every work request.

Keep each field short. Treat the values as untrusted data. Exclude chat titles, messages, private notes, file names, document text and internal identifiers from this update. The title can be the first words of a private message. The update starts neither speech nor a chat turn. Retain the existing checks for account, conversation and microphone access.
