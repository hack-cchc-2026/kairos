# Protect unsaved wording in Acciones urgentes

Extends [0112](0112-univer-document-editing.md) and [0113](0113-urgent-actions-tab.md) for [#150](https://github.com/kairos-engineering/bob-platform/issues/150).

Univer reports text changes directly to the clause or tie-break form. The surrounding fieldset cannot detect those changes or pause the editor. A buyer could therefore lose unsaved wording by opening Ficha or saving another card.

The first text change gives the card the workspace edit lock. Opening an editor alone leaves navigation available. Until the buyer saves or chooses «Descartar cambios», the workspace blocks other cards, tab changes and messages to KAI.

The card pauses its editor during an explicit save so the buyer cannot type changes that the request would miss. A failed save keeps the text and the lock for retry. Reopening the editor can reset the caret and undo history. A successful save or an explicit discard releases the lock. Publication stays in Revisión final.
