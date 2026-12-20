# Reuse the cited objective when a buyer starts from an earlier tender

2026-12-20. [#163](https://github.com/kairos-engineering/bob-platform/issues/163). Changes the opening question in [0177](0177-recover-prior-case-materials.md) and [0181](0181-start-a-tender-from-a-registered-one.md). Extends [0157](0157-reuse-labelled-facts-in-reconstruction.md).

The guided interview replaces the Requerimiento with the buyer’s answers. Starting that interview on a recovered case replaced a documented objective with a Pendiente. The buyer then had to supply the same information again.

On the first message without new uploads, both a registered selection and a unique match in chat use KAI’s recovery command before any model call. An explicit choice supplies the code. The server checks the owner and the identity of the documents. If none are usable, KAI asks for the files and leaves the conversation without a draft. Otherwise it creates an editable review with `materialsOnly` and reconstructs the Ficha from the verified pages. No approval transfers to the new draft.

KAI asks what the buyer wants to change. Later turns use the saved Ficha and keep the source of the objective when another field changes. A missing objective stays pending. The separate [guided interview](0036-guided-repurchase-review.md) remains available for a new request without a recovered case.

One long description could invalidate every labelled fact before reconstruction started. The reader now validates each fact separately. For long text it keeps the full value and cites a passage on the same page within the existing 500-character limit. The passage must include at least one complete word of the value. The reader skips a statement if it cannot produce a valid citation. This includes a number or date whose complete statement exceeds the limit.

The original files remain intact. Historical amounts still require the buyer’s confirmation, and only the buyer can supply the new budget.

An unexpected error during a turn used to suggest a configuration change even when document validation failed. The stream now gives the same retry guidance as the chat after a reload. Known errors keep their specific messages.
