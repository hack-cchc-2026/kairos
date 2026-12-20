// Older replies sometimes echoed a second plan. Only omit the labelled
// two-column status table. Keep the surrounding answer and evidence intact.
const management =
  /^(?:#{1,6} +|\*\*)?Estado de la gesti[oó]n:?(?:\*\*)?[ \t]*\r?\n(?:[ \t]*\r?\n)*\|[ \t]*Acci[oó]n[ \t]*\|[ \t]*Estado[ \t]*\|[ \t]*\r?\n\|[ :|-]+\|[ \t]*(?:\r?\n\|[^\r\n]*\|[ \t]*)+/gimu;
export function answerText(text: string) {
  return text.replace(management, "");
}
