# Review and send from the Oferta

Extends [0086](0086-workspace-derived-from-what-the-account-reads.md) and exposes [0094](0094-submit-reviewed-offer.md) and [0095](0095-demo-reviews.md) in the workspace. A supplier requests the two reviews through an ordinary Bob turn from «Para enviar» after completing the three Etapas. This preserves turn admission, spend controls and activity.

The supplier sees the source paths, stored quotes and read number for each private report. Only current admissibility findings have checkboxes. Selection belongs to the displayed Oferta and revision so an edit or replacement report clears it, even if a finding ID repeats. The button sends that selection and revision only on the person's click. A submitted Oferta stays read-only. The buyer article carries the received Oferta ID to distinguish submissions with identical display values. Its projection still omits reviews and acceptance.

Run `npm run e2e -- e2e/delivery.spec.ts` against a local demo. The setup creates a published tender for the signed-in buyer. The supplier creates the Oferta in the workspace.
