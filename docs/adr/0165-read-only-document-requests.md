# Keep the Borrador intact during file and draft reads

_Extends [0016](0016-subagents-run-behind-a-server-delegate-tool.md) and [0112](0112-univer-document-editing.md) for [#148](https://github.com/kairos-engineering/bob-platform/issues/148)._

Both agents could replace the title and body of a Borrador when the person
asked «Resume el adjunto». The server used the presence of a Borrador to choose
the write tool. The demo also appended the request as a paragraph.

Use the person's current message to recognize a read-only request. This includes
[transcribed speech](0107-one-conversation-for-speech-and-text.md). Keep the
current document available for context, along with page lookup and citations.
Omit both document tools from the server's allowed list for that turn. A forced
call fails the turn under 0016. The demo skips the draft write as well.

Treat quoted text as content before looking for sentences, actions, sources
or restrictions. A citation can contain a whole instruction, including
another quotation. In «Cambia el título a “Solo lectura”», the quoted words
provide the title. Only the permission check and source selection mask them.
The model still receives the original request.

When the person mentions a source, require a clear request to write. A verb
like «incluye» or «cambia» can introduce a question. Keep «¿Incluye el precio
del PDF el IVA?» and «¿Cambia el plazo según el PDF?» read-only even when
speech transcription drops the question marks. A follow-up can omit the
source as well. Treat «el precio incluye IVA» as a question and «Incluye
el IVA en el precio» as an edit. This protects the draft when a short
statement could also be a correction. The same rule applies when the verb
comes first, as in «incluye el precio el IVA» or «incluye el precio total
IVA». In «incluye el valor del contrato IVA», «del contrato» describes
the value. The question still asks whether the value includes IVA.
«Incluye el IVA en el valor del contrato» requests an edit.

Check where each action sends its result. «Incluye el precio del PDF en tu
respuesta» and «¿Puedes incluir el plazo del PDF en este mismo chat?» both
ask for a chat reply. Spoken replies follow the same rule. A request to
answer applies across the message, even when the person names the content
first or separates the actions with a period. «Responde e incluye el plazo
del PDF», «Incluye el plazo del PDF y respóndeme en voz alta» and «Responde
por voz. Incluye el plazo del PDF» all put the deadline in the reply.
After a question or summary, additional details also belong in the answer
by default. A separate action can still name the Borrador.
In «Resume el PDF en el chat y añade la garantía al borrador», only the
second action requests an edit. The same applies when the second action
requests a new editable document.

The chat can supply material for an edit. In «Reemplaza el último párrafo
del borrador por tu mensaje», the message supplies the replacement text.
In «Agrega al borrador el plazo que mencionaste en tu mensaje», the
person names the Borrador as the destination and the message as the source.
«Agrega al borrador el plazo que mencionaste por voz» also requests an edit.
«Subraya el título del borrador en tu mensaje» asks for a chat reply.

Read the action or output the person requests after «quiero» or «necesito».
«Quiero saber qué garantía figura en el borrador» asks for information.
Even «Quiero saber si puedes cambiar el título del borrador» leaves it
intact. «Quiero cambiar el título del borrador» and «Quiero que cambies
el título del borrador» both request an edit. Only interpret a subjunctive
verb as an instruction when it starts the requested action. «Quiero que
corrijas el título del borrador» asks for a correction. «Quiero que me
expliques por qué se pide que corrijas el título» asks for an explanation.

The word «y» can join two facts in one question. In «Quiero saber si el
precio del PDF incluye IVA y cambia según la cantidad», both verbs describe
the price. Keep the whole question read-only. In «Lee el PDF y añade un
resumen al borrador», the second action names where to put the summary.
An explicit request to write can also follow a question in a new sentence
or after a sequence marker. In «¿Qué dice el PDF? También elimina el último
párrafo del borrador», the person requests an answer and a deletion.
In «Dime si el PDF incluye IVA y luego agrega
la garantía al borrador», the person requests an edit. In «Dime si puedes
leer el PDF y luego crear un documento editable», both infinitives belong
to the question.

Keep a count or a list of parts with its verb. «Borra las treinta y dos
primeras oraciones del borrador» requests the same edit as «Borra las 32
primeras oraciones del borrador». In «Elimina el primer y el último párrafo
del borrador», one action applies to both paragraphs. The person can also
name the draft first, as in «Elimina del borrador el último párrafo».

The person can still request a detail from a source («Incluye la garantía del
PDF»), specify a change («Cambia el plazo a 30 días según el PDF») or name a
destination («Resume el adjunto en un documento editable»). In «Incluye el
precio total del PDF en el borrador», the source leads straight to the
destination. In «incluye el precio del PDF el IVA en el borrador», the
question asks about IVA. Attachment text, previous requests and account
notes cannot grant permission to write.

A paragraph count or format describes the chat answer. To write a summary,
the person must request a document or identify where to put the summary,
such as the second paragraph of the draft. A location can also identify
the source. «Resume los plazos indicados en el borrador» asks about existing
text. «Resume el PDF en el borrador» names a separate source and destination.
«Necesito que hagas un resumen del PDF en un documento editable» also
requests a document. The destination can come first, as in «Resume en un
documento editable el PDF». A description such as «el PDF de la licitación»
still identifies the file. In «Resume el PDF que figura en el borrador»,
the Borrador tells the agent where to find the reference.

The standalone command «Documento editable» opens or continues an edit.
Questions and reading instructions containing the phrase stay read-only.

Read the target within the edit clause. «Documento editable» identifies the
draft, and a following clause can protect the rest of that draft.
An instruction to leave the whole Borrador intact takes precedence. A person
can still ask to change one part and preserve another, as in «Cambia el plazo
sin tocar el título» or «Cambia el título y deja el resto del documento sin
cambios».

«Pon en negrita el primer párrafo del borrador» and «Deja en negrita
el primer párrafo del borrador» request the same formatting. The person
can also put «en negrita» after the paragraph. «Subraya» and «Quiero
que subrayes» request underlining directly. When the person specifies
«en tu respuesta», the formatting applies only to the reply.

The rule recognizes common wording. It can misclassify unfamiliar phrasing,
especially when one message combines a question and an edit. Other follow-ups
keep the existing document tools so people can still say «Más breve, por favor».

When the person asks «¿Qué dice el borrador?», the shared simulator shows up
to 300 characters of the current Borrador. If the draft is missing or empty,
the simulator says so. A draft excerpt carries no attachment citation.
A question can name a different topic. «¿Qué dice el borrador sobre las
bases?» still asks for the draft. «¿Qué dice el PDF sobre el borrador?»
asks for the file. Ignore sources the person excludes, even if speech
transcription omits the comma. «Resume mi borrador, no el PDF» quotes the
draft, as do «Resume mi borrador sin citar el PDF» and «Resume mi borrador,
excluye el PDF adjunto». «Omite el PDF» and «Ignora el archivo adjunto»
also exclude the attachment, even in a separate sentence. If the person
only excludes the attachment, the simulator uses the Borrador or reports
that none exists. This prevents the default file lookup from citing a
page the person just excluded.
«Resume el PDF, no el borrador» and «Sin modificar el borrador, resume
el adjunto» keep the attachment excerpt and its page citation.

Keep a reference to the contents with its source. In «Resume solo el
borrador. Omite el contenido del PDF», the exclusion covers the PDF.
In «Crea con la información del PDF un documento editable», the PDF
supplies the material and the person requests a new document.

In the offline simulator a supplier can work on a file or a draft before
choosing a Licitación. In that case Bob hands document requests back to the
shared simulator, which can cite a page without writing a revision. The file
can describe a Licitación. Asking Bob whether to participate still requires a
selected Licitación, even when the person mentions the same file or asks for
personal advice («¿Me recomiendas que participe según el PDF?»). Preparing
an Oferta also requires that selection. «Necesito un borrador de la oferta»
requests the same work as «Prepara el primer borrador de la oferta». This
includes requests for help preparing the Oferta and instructions that
start with «Según el PDF», with or without a comma. Keep a qualifier such
as «adjunto» with the source when identifying the requested action.
«Con el PDF adjunto crea un documento editable» and «Crea con el PDF
adjunto un documento editable» both request a document. The source can
come between the verb and the requested output.
«Usa el PDF adjunto para preparar mi oferta» requires a Licitación.
Preparing a Borrador «para postular», «para participar» or «para ofertar»
also requires one. Before selection, Bob can still summarize requirements,
review an existing draft in the file or read an attached Oferta. With an
Oferta open, the scripted preparation and review steps keep their existing
priority.
