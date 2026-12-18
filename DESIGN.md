# bob-agent interface guide

The scaffold provides a public entry point and a private workspace. Keep the public page empty apart from the project name and the entry action. A new agent profile can change what the agent does without changing navigation, layout or visual styling.

## Screens

| Route        | Layout and behavior                                                                                                                                                                                    | Source                                                                    |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| `/`          | A centered header up to `max-w-5xl` with `p-6` around the page. Show “bob-agent” and one link. “Iniciar sesión” leads to login. “Abrir agente” leads to the workspace when signed in.                  | [Home](src/app/page.tsx)                                                  |
| `/login`     | One centered form up to `max-w-sm`. Email and password are always visible. “Crear cuenta” also requests a name. Show a distinct wait message after rate limiting.                                      | [Login](src/app/login/page.tsx)                                           |
| `/chat`      | A single column up to `max-w-3xl`, with `h-dvh`, `p-4` and `gap-4`. Signed-out visitors go to login. “Conversaciones” opens a left sheet. “Nuevo chat” starts an empty view. “Salir” ends the session. | [Access](src/app/chat/page.tsx) · [Workspace](src/app/chat/workspace.tsx) |
| `/chat?id=…` | The same workspace with a saved conversation. Once a draft exists, “Conversación” and “Borrador” share the available space through tabs.                                                               | [Thread](src/app/chat/thread.tsx) · [Editor](src/app/chat/workspace.tsx)  |

## Visual foundations

[components.json](components.json) selects the shadcn/ui `radix-nova` preset, neutral colors and Lucide icons. [globals.css](src/app/globals.css) defines the Tailwind theme. Use the existing [UI components](src/components/ui/) and their built-in variants. Compose screens in the route folder. Keep profile-specific styling out of shared primitives.

| Decision          | Apply it here                                                                                                                                                                                   |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Surfaces and text | Use `background` and `foreground` for the page. Reserve `muted-foreground` for secondary text such as file limits and the demo notice.                                                          |
| Actions           | Use the default button for the main action, outline for secondary actions, and ghost or link for navigation. Use the destructive alert for login and send errors.                               |
| Typography        | Inherit the app font. The login heading uses `text-xl font-semibold`. Use component defaults for fields, buttons and messages. Use `text-sm` for the demo notice and `text-xs` for input hints. |
| Shape and focus   | The base radius is `0.625rem`. Use the preset radius, border and focus-ring tokens. Preserve keyboard focus indicators.                                                                         |
| Theme             | The stylesheet defines light and dark tokens. The scaffold has no user-facing theme switch.                                                                                                     |

## Component map

| Interaction             | Composition                                                               | Behavior to preserve                                                                                                                                                                              |
| ----------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Account access          | `FieldGroup`, `Field`, `FieldLabel`, `Input`, `Button`, `Alert`           | Keep labels visible. Set password autocomplete according to sign-in or registration.                                                                                                              |
| Conversation list       | `Sheet`, `SheetTitle`, `Button`                                           | The list opens on demand. Truncate long conversation titles in the list.                                                                                                                          |
| Message history         | `MessageScroller`, `Message`, `Bubble`                                    | Align user messages to the end and assistant replies to the start. Use the ghost bubble for replies. Preserve line breaks. Let the scroller manage following and returning to the latest message. |
| Message input           | `InputGroup`, `InputGroupTextarea`, `InputGroupAddon`, `InputGroupButton` | Enter sends. Shift+Enter inserts a line break. Enter during keyboard composition must not submit. Label the icon buttons “Adjuntar archivos” and “Enviar”.                                        |
| Attachments and sources | `Attachment`, outline `Button`, `Dialog`                                  | Show selected filenames. A source button includes the filename and page. Open the exact excerpt in a dialog and support Escape to close it.                                                       |
| Work in progress        | `Trace`, `TraceLine`, `TraceTitle`                                        | Announce visible activity with a status region. Show the reply as it arrives. Keep internal instructions and tool arguments out of the activity label.                                            |
| Draft                   | `Tabs`, `Input`, `Textarea`, `Button`                                     | “Guardar” creates a revision. “Descartar” restores the saved text. “Descargar TXT” exports the body currently in the editor.                                                                      |

## Memory controls

“Conversaciones” opens a sheet with a “Memoria” button. The [memory dialog](src/app/chat/memory-dialog.tsx) uses the shared `Dialog`, `Field`, `Textarea`, `Switch` and `Button` components. Keep account preferences and read-only conversation excerpts in distinct sections. A new chat with no summary shows only the preferences editor.

The switch starts off. Keep notes editable while it is off. “Borrar memoria” clears the pending form and switches sharing off. Only “Guardar memoria” persists edits or deletion. Closing the dialog without saving discards pending changes. The copy explains what goes to the model, which changes affect future turns and what the simulator does. Show a failed read or write inside the dialog.

## State and copy

- **Empty conversation.** Show “¿En qué te puedo ayudar?” with the composer available. Leave domain examples to the specialization.
- **Demo.** Keep “Modo de prueba · respuestas simuladas” visible above the conversation. It identifies the simulator even when a draft looks complete.
- **Sending.** Disable the composer, navigation and draft tab while a reply is pending. Replace the provisional reply with saved history when the turn ends.
- **Unsaved edits.** Disable the conversation tab and workspace navigation until the user saves or discards the changes. On a version conflict, keep the local text available.
- **Errors.** Put feedback next to the affected task. State what the person can do next. Give a wait instruction for rate limits instead of asking the person to change credentials.

Use concise Spanish and the [glossary](GLOSSARY.md). Keep the existing voseo in instructions and infinitives in action labels. Use “Borrador” for the editable document and “Guardar” for the action that creates a version.

## Review a UI change

Run the [browser scenarios](e2e/account.spec.ts) using the [local setup](README.md). Also check a narrow phone viewport and a desktop viewport. Verify that the header and file controls fit, long filenames remain usable, and the composer stays reachable while scrolling. Navigate with the keyboard, open and close a source, and verify focus returns to its trigger. Check that an edited draft survives saving and reloading.
