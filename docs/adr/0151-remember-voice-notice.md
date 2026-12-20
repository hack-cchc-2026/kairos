# Remember the voice notice for each account in this browser

This refines activation in [0107](0107-one-conversation-for-speech-and-text.md) and [0150](0150-one-microphone-per-call.md) for [#72](https://github.com/kairos-engineering/bob-platform/issues/72).

Show the ElevenLabs disclosure before first use. Remember the acknowledgement in local storage only when the microphone reaches the listening state. Scope the flag to a version of the disclosure and a digest of the account ID so another account on the device sees its own notice. If browser storage is unavailable, keep the notice.

Every call requires an explicit click. The flag grants no browser permission and has no role in server authorization. The browser can still ask again when permission expires or is revoked.
