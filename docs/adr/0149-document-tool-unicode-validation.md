# Validate document Unicode on the server

_Accepted for [#142](https://github.com/kairos-engineering/bob-platform/issues/142). Extends [0112](0112-univer-document-editing.md) and keeps the transports in [0096](0096-astra-uses-responses-with-medium-reasoning.md)._

Luna rejected the Chat Completions request before answering either role.
The JSON Schema for createDocument contained JavaScript Unicode property
escapes in the text and font patterns. Even a question about a PDF included
the tool definition. The same schema serves reviseDocument.

Keep both Unicode checks as Zod refinements. The server still validates each
run and font before staging an edit. The provider receives the length bounds
and structure without those two patterns. The stored Univer body retains its
own validation. No saved document or model setting needs to change.
