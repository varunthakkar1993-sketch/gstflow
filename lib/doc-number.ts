// The next document number for the public tools, which have no account to count
// in. Remembers the last number used in this browser, e.g. "RCP-009" -> "RCP-010".
// Browser only.

type Kind = "quotation" | "receipt" | "invoice";
const key = (kind: Kind) => `paavti_last_number_${kind}`;

export function bumpNumber(n: string): string {
  return n.replace(/(\d+)(\D*)$/, (_, digits: string, rest: string) =>
    String(BigInt(digits) + BigInt(1)).padStart(digits.length, "0") + rest);
}

export function nextDocNumber(kind: Kind, first: string): string {
  try {
    const last = localStorage.getItem(key(kind));
    return last ? bumpNumber(last) : first;
  } catch {
    return first; // storage blocked
  }
}

export function rememberDocNumber(kind: Kind, number: string) {
  try {
    if (number.trim()) localStorage.setItem(key(kind), number.trim());
  } catch {
    /* storage blocked */
  }
}
