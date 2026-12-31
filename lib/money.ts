export function parseNairaToMinorUnits(value: string) {
  if (!/^\d+(?:\.\d{1,2})?$/.test(value) || value.length > 20) return null;
  const [whole, fraction = ""] = value.split(".");
  const minor = BigInt(whole) * BigInt(100) + BigInt(fraction.padEnd(2, "0"));
  if (minor <= BigInt(0) || minor > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return Number(minor);
}

export function formatMinorUnitsForInput(value: number | string) {
  const amount = BigInt(value);
  return `${amount / BigInt(100)}.${String(amount % BigInt(100)).padStart(2, "0")}`;
}

export function formatNairaFromMinorUnits(value: number | string) {
  const parsed = BigInt(value);
  const negative = parsed < BigInt(0);
  const amount = negative ? -parsed : parsed;
  const formatted = `₦${new Intl.NumberFormat("en-NG").format(amount / BigInt(100))}.${String(amount % BigInt(100)).padStart(2, "0")}`;
  return negative ? `−${formatted}` : formatted;
}
