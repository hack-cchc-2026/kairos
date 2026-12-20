# End voice when a tab becomes hidden

[0150](0150-one-microphone-per-call.md) releases the microphone on navigation. A tab can also become hidden without navigating. A background conversation could then submit speech meant for a different task.

End the call on loss of document visibility, including while waiting for a token or permission. Keep any admitted turn under [0108](0108-admitted-turns-survive-reload.md). Returning to the tab never restarts listening. The user can start again with the normal voice button.
