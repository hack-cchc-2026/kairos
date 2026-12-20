# Let people choose a saved original after an upload fails

2026-12-20. [#114](https://github.com/kairos-engineering/bob-platform/issues/114). Extends [0105](0105-private-attachment-originals.md) and [0106](0106-attachment-error-codes.md).

KAI can save an original before OCR fails. The composer kept the upload selected for a retry, which hid the saved original until the buyer reloaded the page. Bob had the same problem with previous originals after rejecting a new file.

Keep **Volver a procesar** available when the conversation has originals. Choosing an original clears the file input and its labels. Attaching files clears the original selection. Both choices preserve the message. The person still decides when to send, and the server still rejects mixed sources. A failed upload without a saved copy stays available for correction.
