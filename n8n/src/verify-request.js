const FIELDS = [
  "event",
  "loanId",
  "toolName",
  "recipientEmail",
  "counterpartyName",
  "status",
  "startDate",
  "endDate",
];
const TOLERANCE_SECONDS = 300;
const secret = $env.LENDLOOP_OUTBOUND_SECRET;
const root = $input.first().json;
const headers = root.headers ?? {};
const body = root.body && typeof root.body === "object" ? root.body : root;

function headerValue(name) {
  const value = headers[name] ?? headers[name.toLowerCase()] ?? "";
  return Array.isArray(value) ? String(value[0] ?? "") : String(value);
}

const timestamp = headerValue("x-lendloop-timestamp");
const signature = headerValue("x-lendloop-signature");
const fields = {};
let missing = false;
for (const key of FIELDS) {
  const value = body[key];
  if (typeof value !== "string") missing = true;
  fields[key] = typeof value === "string" ? value : "";
}

let valid = false;
let reason = "bad_signature";
if (!secret || String(secret).length < 16) {
  reason = "not_configured";
} else if (missing) {
  reason = "invalid_body";
} else if (!/^\d{10}$/.test(timestamp)) {
  reason = "invalid_timestamp";
} else if (Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp)) > TOLERANCE_SECONDS) {
  reason = "timestamp_out_of_range";
} else {
  const expected = lendloopSign(String(secret), timestamp, fields);
  valid = lendloopSafeEqual(expected, signature);
  reason = valid ? "" : "bad_signature";
}

const notification = valid
  ? {
      channel: "mock",
      to: fields.recipientEmail,
      subject: fields.event + ": " + fields.toolName,
      body: [fields.counterpartyName, fields.status, fields.startDate, "to", fields.endDate].join(" "),
    }
  : null;

return [
  {
    json: {
      valid,
      reason,
      notification,
      event: fields.event,
      loanId: fields.loanId,
    },
  },
];
