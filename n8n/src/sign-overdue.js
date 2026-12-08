const secret = $env.LENDLOOP_INBOUND_SECRET;
const site = $env.CONVEX_SITE_URL;
if (!secret || String(secret).length < 16) {
  throw new Error("LENDLOOP_INBOUND_SECRET is not set");
}
if (!site) {
  throw new Error("CONVEX_SITE_URL is not set");
}
const payload = { nonce: lendloopNonce() };
const timestamp = lendloopTimestamp();
const signature = lendloopSign(String(secret), timestamp, payload);
return [
  {
    json: {
      url: String(site).replace(/\/$/, "") + "/n8n/overdue-loans",
      timestamp,
      signature,
      payload,
    },
  },
];
