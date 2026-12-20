const dayMs = 86400000;

const beyondMilliseconds = (value: string) =>
  /\.\d{3}(\d+)/.exec(value)?.[1] ?? "";

function subMillisecondOrder(left: string, right: string) {
  const [a, b] = [beyondMilliseconds(left), beyondMilliseconds(right)];
  const width = Math.max(a.length, b.length);
  const [first, second] = [a.padEnd(width, "0"), b.padEnd(width, "0")];

  return first < second ? -1 : first > second ? 1 : 0;
}

export const compareInstants = (left: string, right: string) =>
  Math.sign(Date.parse(left) - Date.parse(right)) ||
  subMillisecondOrder(left, right);

export function wholeDaysBetween(from: string, to: string) {
  const elapsed = Date.parse(to) - Date.parse(from);
  const borrowed = subMillisecondOrder(to, from) < 0 ? 1 : 0;

  return Math.floor((elapsed - borrowed) / dayMs);
}
