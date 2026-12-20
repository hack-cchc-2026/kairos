# Show Progreso as a Spanish phrase chosen by the chat

_Accepted 2026-12-20. Changes how the chat displays the «Progreso» notice named in [0100](0100-workspace-navigation.md). The `activity` event and the traces stay as they are._

In production at d565f0c, a buyer who asked KAI about a PDF by speech or text saw «Progreso · readPages» and «Progreso · cite». The server sends the internal step as the `activity` label, either `step` or `subagent · step`, and the chat displayed it verbatim. The scroll button also announced «Scroll to end».

The chat now converts the label into a short Spanish phrase from a table in `src/app/chat/progress.ts`. The table covers every tool and Subagente of KAI and Bob, the demo steps, and the editable-document tools from [#98]. It keys only the step, so `history-analyst · cite` reads «Verificando las citas». A label the table lacks, including the initial state before any tool runs, reads «Trabajando en tu solicitud». The chat therefore never shows an internal name, an argument or an ID, even when a new tool ships before its phrase. A test fails when any registered tool or Subagente lacks a phrase. The scroll button announces «Ir al último mensaje».

The server keeps emitting internal names. Traces, PostHog step names and the `activity` contract still record which tool ran, so the stream, voice turns and reload recovery from [0108](0108-admitted-turns-survive-reload.md) remain unchanged. Translating on the server would have changed what traces record and would have spread display copy across every profile that emits a label.

[#98]: https://github.com/kairos-engineering/bob-platform/issues/98
