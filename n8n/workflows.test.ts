import { createHmac } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { canonicalize, signFields } from "../shared/hmac";

const workflowDir = join(process.cwd(), "n8n/workflows");

function workflows() {
  return readdirSync(workflowDir)
    .filter((name) => name.endsWith(".json"))
    .map((name) => ({
      name,
      json: JSON.parse(readFileSync(join(workflowDir, name), "utf8")) as {
        nodes: {
          name: string;
          type: string;
          parameters?: { jsCode?: string };
          retryOnFail?: boolean;
          maxTries?: number;
          waitBetweenTries?: number;
        }[];
      },
    }));
}

describe("exported n8n workflows", () => {
  test("keep secrets in env expressions and retry HTTP calls", () => {
    const files = workflows();
    expect(files.map((file) => file.name).sort()).toEqual([
      "error-handler.json",
      "overdue-reminders.json",
      "request-notification.json",
    ]);
    const httpNodes = files.flatMap((file) =>
      file.json.nodes.filter((node) => node.type === "n8n-nodes-base.httpRequest"),
    );
    expect(httpNodes.length).toBeGreaterThanOrEqual(3);
    for (const node of httpNodes) {
      expect(node.retryOnFail).toBe(true);
      expect(node.maxTries).toBeGreaterThanOrEqual(3);
      expect(node.waitBetweenTries).toBeGreaterThan(0);
    }
    const raw = files.map((file) => JSON.stringify(file.json)).join("\n");
    expect(raw).toContain("$env.LENDLOOP_OUTBOUND_SECRET");
    expect(raw).toContain("$env.LENDLOOP_INBOUND_SECRET");
    expect(raw).not.toMatch(/sk_live_|sk_test_[A-Za-z0-9]{10,}|BEGIN PRIVATE/);
    expect(raw).not.toMatch(/LENDLOOP_[A-Z_]*SECRET"\s*:\s*"[^$]/);
  });

  test("uses the same HMAC canonicalization as Convex", async () => {
    const source = readFileSync(join(process.cwd(), "n8n/src/hmac.js"), "utf8");
    const request = JSON.parse(
      readFileSync(join(workflowDir, "request-notification.json"), "utf8"),
    ) as { nodes: { name: string; parameters?: { jsCode?: string } }[] };
    const verifier = request.nodes.find((node) => node.name === "Verify signature");
    expect(verifier?.parameters?.jsCode).toContain("function lendloopCanonical");
    expect(verifier?.parameters?.jsCode).toContain(source.trim());

    const fields = { b: "2", a: "1 & 2" };
    const timestamp = "1700000000";
    const secret = "test-secret-value";
    const nodeDigest = createHmac("sha256", secret)
      .update(`${timestamp}.${canonicalize(fields)}`)
      .digest("hex");
    expect(await signFields(secret, timestamp, fields)).toBe(nodeDigest);
  });
});
