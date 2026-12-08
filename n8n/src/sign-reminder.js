const secret = $env.LENDLOOP_INBOUND_SECRET;
const site = $env.CONVEX_SITE_URL;
const loan = $input.first().json;
if (!secret || String(secret).length < 16 || !site) {
  throw new Error("Convex signing env is not set");
}
const payload = {
  nonce: lendloopNonce(),
  loanId: String(loan.loanId),
  day: String(loan.day),
  status: "sent",
  idempotencyKey: String(loan.idempotencyKey),
};
const timestamp = lendloopTimestamp();
const signature = lendloopSign(String(secret), timestamp, payload);
return [
  {
    json: {
      url: String(site).replace(/\/$/, "") + "/n8n/reminders",
      timestamp,
      signature,
      payload,
    },
  },
];
