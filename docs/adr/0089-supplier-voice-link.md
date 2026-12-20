# Suppliers open Bob's voice page from Cuenta

_Proposed for [#72](https://github.com/kairos-engineering/bob-platform/issues/72). Extends [0050](0050-bob-voice.md) and [0086](0086-workspace-derived-from-what-the-account-reads.md)._

The workspace left voice to the separate page in 0050. Suppliers had to know its URL. Add «Hablar con Bob» to the supplier's «Cuenta» menu on both the home list and the conversation screen.

Open `/voz` in a new tab without a referrer or opener. The original tab keeps unsent text and the voice page receives no conversation ID. Only the person pressing the waveform can start a call. The server still enforces the access policy in 0050. The call cannot read documents, change an Oferta or confirm an amount.
