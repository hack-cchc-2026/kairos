# Keep one microphone per voice call

This updates [0107](0107-one-conversation-for-speech-and-text.md) for [#72](https://github.com/kairos-engineering/bob-platform/issues/72). Reopening Scribe after each reply requested another browser capture, which could trigger a permission prompt midway through a conversation.

Use one Scribe connection once the microphone is ready. Disable its audio track while submitting a message, playing a reply or waiting for a typed turn. Scribe sends silence during these pauses, which can count toward provider usage. Ignore transcripts outside the listening phase. Restart the silence timer when listening resumes and keep the ten-minute call limit.

Cancel an unfinished connection if typing interrupts setup. Release the capture on stop, failure, timeout or navigation. A new call still requires a click.
