# Treat quoted wording as content in document requests

Extends [0165](0165-read-only-document-requests.md) for [#148](https://github.com/kairos-engineering/bob-platform/issues/148).

KAI and Bob could interpret a sentence inside a quotation as a separate
instruction. Asking about «Lee el PDF y cambia el título del borrador a Otro»
could then give the model permission to revise a manual draft.

Before splitting the current request into actions, the server replaces each
quotation with an empty quoted value in the copy used for intent detection.
It keeps the original message for the model and the editor. An unclosed
quotation extends to the end of the message. A double quote after a number
can denote inches, so it does not open a quotation.

A quotation alone grants no write access. The surrounding request can still
direct an edit. In «En el borrador, cambia “24 meses” por “36 meses”», the
verb and replacement identify the edit. A named paragraph or title can also
be the destination of an insertion. Restrictions outside the quotation still
apply. The simulator uses the same interpretation when choosing the source
and deciding whether to save a version.
