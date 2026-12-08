function lendloopCanonical(fields) {
  return Object.keys(fields)
    .sort()
    .map((key) => encodeURIComponent(key) + "=" + encodeURIComponent(fields[key] ?? ""))
    .join("&");
}

function lendloopSign(secret, timestamp, fields) {
  const crypto = require("crypto");
  const message = timestamp + "." + lendloopCanonical(fields);
  return crypto.createHmac("sha256", secret).update(message).digest("hex");
}

function lendloopSafeEqual(expected, received) {
  const crypto = require("crypto");
  const left = String(expected).trim().toLowerCase();
  const right = String(received).trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(left) || !/^[0-9a-f]{64}$/.test(right)) return false;
  return crypto.timingSafeEqual(Buffer.from(left, "utf8"), Buffer.from(right, "utf8"));
}

function lendloopNonce() {
  return require("crypto").randomBytes(16).toString("hex");
}

function lendloopTimestamp() {
  return String(Math.floor(Date.now() / 1000));
}
