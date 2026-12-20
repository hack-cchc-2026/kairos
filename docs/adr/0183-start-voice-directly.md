# Start voice with one click

Supersedes [0151](0151-remember-voice-notice.md) for [#155](https://github.com/kairos-engineering/bob-platform/issues/155).

People had to click twice to start a call whenever the browser cleared or blocked local storage.

Choosing «Hablar con KAI» or «Hablar con Bob» starts the connection directly. The button describes how ElevenLabs handles speech and how the chat saves messages. The app no longer reads or writes an acknowledgement. The browser controls microphone permission.

Opening a conversation leaves the microphone off. Each call still requires a click, including after [returning to a hidden tab](0153-stop-voice-on-hidden-tabs.md). Keep the [account check](0155-bind-voice-to-the-open-account.md) and the [conversation ownership check](0152-check-conversation-before-voice.md) before capture.
