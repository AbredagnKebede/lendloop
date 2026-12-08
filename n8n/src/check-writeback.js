const body = $input.first().json;
if (!body || body.ok !== true) {
  const reason = body && body.error ? String(body.error) : "write_back_failed";
  throw new Error("Reminder write-back was rejected: " + reason.slice(0, 80));
}
return [{ json: { ok: true, duplicate: Boolean(body.duplicate) } }];
