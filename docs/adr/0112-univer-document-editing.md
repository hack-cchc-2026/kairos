# Edit document text in Univer Docs

_Accepted for [#98](https://github.com/kairos-engineering/bob-platform/issues/98). Extends [0004](0004-delivery-and-drafts.md) and [0043](0043-technical-clause-review.md)._

A request for an editable document used to produce a title and a plain text box.
The person could edit the wording but could not keep formatting between versions.
KAI and Bob now share one document editor, Univer Docs. The browser loads the
SDK when a person opens an editor. The agent supplies content and never selects
an editor. If the SDK fails to load, the workspace must keep the saved version
intact and show the error.

## Conversation documents

Each conversation keeps one Borrador. Its title identifies the document in the
workspace. Its content is a validated Univer document body. The server accepts
structured content from the agent and validates the body from the browser.
Each save appends a Versión under the existing ownership and revision checks.
Older versions open in Univer without a separate legacy editor. The editor fills
the tab. The title stays in the document metadata. After typing pauses, the
client sends one revision at a time. Edits that arrive during a write use the
revision returned by that write. A successful save updates the workspace and
keeps the open SDK instance so the caret and undo history survive. A failed
save keeps the local text and the navigation lock until the person retries
or corrects the content. A retry still checks the original revision.
The agent and the person take turns writing. Pending and recovering turns
lock the editor through the workspace refresh. A local save still allows typing.

Migration 0016 keeps the original text column for a rolling deployment.
If an old server returns a revision without a Univer body, the browser asks
for a reload before allowing edits to prevent saving a blank document.
Version 1 rows supply plain text on read. Version 2 rows store the document
body in JSONB and a text copy for older readers. The supported body includes
styled text, paragraphs, headings and lists. Tables, images and links cannot
be saved in this format.

## Text within a Licitación or Oferta

Use Univer for clause wording, the tie-break rule, the editable passages of a
repurchase and the technical sections of an Oferta. Each belongs to its existing
record and follows its own save, review and publication rules. These fields keep
wording and paragraph breaks as in 0043. Editing one must never create a second
copy of the Licitación or Oferta in the Borrador.

Read-only sources keep their citations. A price, a date, a chat message and a
personal preference remain separate inputs.
