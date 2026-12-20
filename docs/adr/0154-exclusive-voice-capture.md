# Reserve voice capture across visible chats

[0153](0153-stop-voice-on-hidden-tabs.md) stops a hidden tab. Two windows can remain visible side by side, so a second chat could still submit the same speech.

Acquire the origin's exclusive chat microphone Web Lock before requesting a token. Hold it through muted replies and release it when capture closes. Reject contention immediately. A queued call could otherwise start after its user had stopped expecting it. If the browser cannot provide coordination, leave text chat available and explain why voice cannot start.

This covers tabs sharing the browser's lock manager. It does not control other origins, browser profiles or native applications.
