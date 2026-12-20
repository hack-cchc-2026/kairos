# Architecture decisions

[Browse all decisions](./)

## Document requests

- [0165. Keep the Borrador intact during file and draft reads](0165-read-only-document-requests.md)
- [0189. Treat quoted wording as content in document requests](0189-quoted-document-requests.md)

## Recompra

[0192. Use a cited objective during a guided interview](0192-guided-objective.md) extends [0186](0186-reuse-the-cited-objective.md) to guided drafts.

[0186. Reuse the cited objective](0186-reuse-the-cited-objective.md) changes how KAI starts a draft from an earlier tender.

## Voice

[0194. Answer tender identity questions in the call](0194-kai-tender-questions.md) extends 0191 and replaces the voice choice in 0098.

[0191. Give voice the open tender](0191-voice-in-the-open-tender.md) extends the call context from [0178](0178-voice-during-a-turn.md).

[0183](0183-start-voice-directly.md) replaces the per-account confirmation in [0151](0151-remember-voice-notice.md). The [account check](0155-bind-voice-to-the-open-account.md) still applies.

[0178. Keep voice available during a spoken turn](0178-voice-during-a-turn.md) updates playback in [0107](0107-one-conversation-for-speech-and-text.md) and listening in [0150](0150-one-microphone-per-call.md).

## PDF originals

- [0189. Keep suppliers’ working copies separate from published evidence](0189-bob-working-copies.md) covers the PDF viewer and private Univer copies in Bob.
- [0184. Open the retained PDF when a buyer reuses a tender](0184-pdf-source-for-reused-tenders.md) updates the viewing rules in [0177](0177-recover-prior-case-materials.md) and [0181](0181-start-a-tender-from-a-registered-one.md).
- [0193. Let the browser PDF viewer fill the document tab](0193-full-tab-pdfs.md) updates the layout in [0115](0115-view-original-pdfs.md) and [0184](0184-pdf-source-for-reused-tenders.md).

## Registered tenders

- [0185. Keep the registered tender dialog usable on phones](0185-registered-tender-dialog-controls.md)
- [0188. Match complete tender codes in registered filenames](0188-match-complete-registered-tender-codes.md)

## Observability

- [0190. Label failed AI events with the operation that failed](0190-posthog-failure-labels.md) extends the turn traces in [0006](0006-posthog-traces-for-agent-turns.md).
