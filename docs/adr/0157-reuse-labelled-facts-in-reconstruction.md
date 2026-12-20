# Reuse labelled statements when the analyst requests them

_Accepted for [#145](https://github.com/kairos-engineering/bob-platform/issues/145). Extends [0085](0085-history-analyst-reads-stated-facts-in-one-step.md) and preserves the evidence rules of [0026](0026-history-analyst-rebuilds-the-ficha-from-cited-facts.md)._

On the four synthetic Las Condes PDFs, Luna took 197 seconds over two turns
and the saved Ficha lacked its general section. Copying every labelled value
and citation into a single tool call risks omissions and consumes output tokens.

The history analyst can now set `includeStatedFacts` on `reconstructTender`.
The server reads the current attachments again using the same registered code
and parser as `readStatedFacts`. Explicit facts take precedence by path.
The combined list stays within the fact limit and passes the fact schema
and the usual checks for page, quote, identity and unit. A conflicting file
cannot supply a labelled fact. Only a person can confirm an amount.

The read tool remains read-only. Omitting the flag or passing false keeps
the existing explicit list semantics. A partial rebuild still removes a
section it can no longer support. No prior extraction is cached or restored.
