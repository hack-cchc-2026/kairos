# bob-agent glossary

Use the Spanish terms in the interface and the identifiers in code. This glossary describes the shared scaffold. Keep vocabulary specific to a specialization in its [agent profile](src/profile/).

## Identity and conversations

| Term         | Code                      | Meaning                                                                                                                                                                                                   |
| ------------ | ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cuenta       | Better Auth `user`        | The identity that owns conversations. Signing out leaves the account and its data intact.                                                                                                                 |
| Sesión       | Better Auth `session`     | Temporary access to an account. The server resolves ownership from the signed-in user.                                                                                                                    |
| Conversación | `conversations`, `Thread` | A private history of messages and attachments with at most one current draft. The interface calls the action that starts one “Nuevo chat”. The first send creates the record.                             |
| Mensaje      | `Message`                 | One saved contribution by a person or the assistant. Its position determines its order in the conversation.                                                                                               |
| Turno        | `runs`                    | One attempt to respond to a user message. A conversation can have one active turn. A failed turn can leave a user message without a saved reply.                                                          |
| Solicitud    | `requestId`               | Identifier for one submission within a conversation. Reusing it with the same input returns the existing run. Sending again with a new identifier starts another attempt.                                 |
| Contexto     | `Input`                   | Material available to the agent for one turn. |

## Files and writing

| Term     | Code                             | Meaning                                                                                                                                                                                 |
| -------- | -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Adjunto  | `DocumentText`                   | Text extracted from a PDF or UTF-8 TXT attached to a user message. Storage keeps the name and ordered page text. The original file bytes are discarded.                                 |
| Página   | `page`                           | One-based location in an attachment. A TXT file has one logical page.                                                                                                                   |
| Cita     | `Citation`                       | A candidate piece of evidence consisting of an attachment ID, page number and exact excerpt.                                                                                            |
| Fuente   | `Source`                         | A citation whose excerpt the server found on the stated page after normalizing whitespace. The match establishes where the text appears. The reader still evaluates the interpretation. |
| Borrador | `Draft`                          | Editable title and plain-text body. “Borrador” names the document in the UI, including after saving.                                                                                    |
| Versión  | `Artifact`, `artifacts.revision` | One saved snapshot of a draft. Revisions share a document ID. The editor opens the latest revision and checks the starting revision on save to prevent overwriting newer edits.         |

For example, uploading a PDF and asking for a draft starts one turn. The reply can contain two sources and create version 1. Editing the text and choosing “Guardar” creates version 2 without a model call. Choosing “Descargar TXT” exports the current body without creating a version.

## Specialization

- **Agente** (`runTurn`) handles a request using the selected execution mode. The server controls access to data and commits the result.
- **Perfil del agente** (`AgentProfile`) supplies the server-side instructions and extra tools. The neutral profile starts with an empty list of extra tools. It applies to the deployment, independently of the signed-in account.
- **Herramienta** (`ToolSpec`) is a named capability with validated input and output. The built-in tools read pages, submit citations and stage a draft or revision. Additional tools belong in [tools.ts](src/profile/tools.ts).
- **Modo de prueba** (`AGENT_MODE=demo`) generates deterministic sample responses locally. It exercises the interface and storage without running model instructions.
- **Modo en vivo** (`AGENT_MODE=live`) sends the turn to a configured model. Use it to evaluate specialized behavior.
- **Actividad** (`activity`) is a temporary progress event during a turn. It does not become a message in the saved history.

See [the shared contracts](src/shared/contracts.ts), [database schema](src/server/schema.ts), [architecture decisions](DECISIONS.md) and [interface guide](DESIGN.md).
