export const LIMITS = {
  nameMin: 2,
  nameMax: 80,
  descriptionMin: 4,
  descriptionMax: 500,
  maxActiveListings: 50,
  maxPendingRequests: 20,
  maxLoanDays: 90,
  secretMin: 16,
} as const;

export function cleanName(input: string): string | null {
  const name = input.trim().replace(/\s+/g, " ");
  if (name.length < LIMITS.nameMin || name.length > LIMITS.nameMax) return null;
  if (/[\u0000-\u001F]/.test(name)) return null;
  return name;
}

export function cleanDescription(input: string): string | null {
  const description = input.trim().replace(/\r\n/g, "\n");
  if (
    description.length < LIMITS.descriptionMin ||
    description.length > LIMITS.descriptionMax
  ) {
    return null;
  }
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(description)) return null;
  return description;
}

export function firstName(name: string): string {
  const part = name.trim().split(/\s+/)[0];
  if (!part) return "Neighbor";
  return part.slice(0, 40);
}

export function sanitizeWorkflowMessage(message: string): string {
  const cleaned = message
    .replace(/[\u0000-\u001F]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const redacted = cleaned
    .replace(/[A-Fa-f0-9]{32,}/g, "[redacted]")
    .replace(/\s*\[line \d+\]/gi, "");
  return redacted.slice(0, 300);
}
