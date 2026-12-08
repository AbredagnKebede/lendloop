const raw = $input.first().json;
const secret = $env.LENDLOOP_INBOUND_SECRET;
const site = $env.CONVEX_SITE_URL;
if (!secret || String(secret).length < 16 || !site) {
  throw new Error("Cannot report the failure because Convex signing env is not set");
}
const workflow = String(raw.workflow?.name || "unknown").replace(/[\u0000-\u001F]/g, "").slice(0, 80);
let message = String(raw.execution?.error?.message || "Workflow failed");
message = message.replace(/[\u0000-\u001F]+/g, " ").replace(/\s*\[line \d+\]/gi, "").replace(/\s+/g, " ").trim().slice(0, 300);
const payload = {
  nonce: lendloopNonce(),
  workflow,
  message,
  loanId: "",
};
const timestamp = lendloopTimestamp();
const signature = lendloopSign(String(secret), timestamp, payload);
return [
  {
    json: {
      url: String(site).replace(/\/$/, "") + "/n8n/failures",
      timestamp,
      signature,
      payload,
      summary: workflow + ": " + message,
    },
  },
];
