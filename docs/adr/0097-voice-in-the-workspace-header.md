# Control voice calls from the workspace header

_Proposed for [#72](https://github.com/kairos-engineering/bob-agent/issues/72). Replaces [0089](0089-supplier-voice-link.md)._

A separate tab made people switch screens to control a call while reading a document. Put the waveform in the header of «Mis licitaciones» and each conversation. Remove the link from «Cuenta». Starting or ending a call keeps the person on the same screen with unsent text intact.

Keep `/voz` available for direct Bob trials. Both views share the same call controls. Only an explicit action starts a call. The voice service receives no conversation ID, chat history or documents.
