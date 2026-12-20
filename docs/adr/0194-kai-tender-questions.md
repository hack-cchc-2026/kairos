# Answer tender identity questions in the call

For [#72](https://github.com/kairos-engineering/bob-platform/issues/72), extend [0191](0191-voice-in-the-open-tender.md) and [0178](0178-voice-during-a-turn.md). KAI can answer a short question about the open tender while the chat handles a request. Sending the same question to the chat caused a second, delayed answer.

Use the Ficha name first. For a guided draft without a name, use the catalog subject when the registered source matches the buyer's exact opening request. Keep the previous tender separate. Only send catalog facts and the bounded workspace fields. Keep message text private. Send questions that need more evidence and requests for work to the chat as before.

Replace the voice choice in [0098](0098-private-voice-per-agent.md). KAI uses Bob's full speech synthesis settings for calls and playback. Keep separate private agents, prompts and account permissions.
