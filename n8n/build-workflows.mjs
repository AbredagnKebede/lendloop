import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const hmac = readFileSync(join(root, "src/hmac.js"), "utf8").trim();

function code(name) {
  const body = readFileSync(join(root, "src", name), "utf8").trim();
  const needsHmac = /lendloop(Sign|Nonce|Timestamp|SafeEqual|Canonical)/.test(body);
  return needsHmac ? `${hmac}\n\n${body}` : body;
}

function node(id, name, type, typeVersion, position, parameters, extra = {}) {
  return {
    id,
    name,
    type,
    typeVersion,
    position,
    parameters,
    ...extra,
  };
}

function codeNode(id, name, file, position) {
  return node(id, name, "n8n-nodes-base.code", 2, position, { jsCode: code(file) });
}

function httpNode(id, name, position) {
  return node(
    id,
    name,
    "n8n-nodes-base.httpRequest",
    4.2,
    position,
    {
      method: "POST",
      url: "={{ $json.url }}",
      sendHeaders: true,
      headerParameters: {
        parameters: [
          { name: "Content-Type", value: "application/json" },
          { name: "X-LendLoop-Timestamp", value: "={{ $json.timestamp }}" },
          { name: "X-LendLoop-Signature", value: "={{ $json.signature }}" },
        ],
      },
      sendBody: true,
      specifyBody: "json",
      jsonBody: "={{ JSON.stringify($json.payload) }}",
      options: { timeout: 15000 },
    },
    { retryOnFail: true, maxTries: 3, waitBetweenTries: 5000 },
  );
}

function connect(map, from, to, output = 0) {
  map[from] ??= { main: [] };
  map[from].main[output] ??= [];
  map[from].main[output].push({ node: to, type: "main", index: 0 });
}

const requestConnections = {};
connect(requestConnections, "Webhook", "Verify signature");
connect(requestConnections, "Verify signature", "Signature valid?");
connect(requestConnections, "Signature valid?", "Log notification", 0);
connect(requestConnections, "Signature valid?", "Respond unauthorized", 1);
connect(requestConnections, "Log notification", "Respond OK");

const requestWorkflow = {
  name: "LendLoop Request Notification",
  active: false,
  settings: { executionOrder: "v1" },
  nodes: [
    node(
      "c1a1b1d1-1111-4111-8111-111111111111",
      "Webhook",
      "n8n-nodes-base.webhook",
      2,
      [0, 0],
      {
        httpMethod: "POST",
        path: "lendloop-request",
        responseMode: "responseNode",
        options: {},
      },
      { webhookId: "lendloop-request" },
    ),
    codeNode("c1a1b1d1-2222-4222-8222-222222222222", "Verify signature", "verify-request.js", [280, 0]),
    node(
      "c1a1b1d1-3333-4333-8333-333333333333",
      "Signature valid?",
      "n8n-nodes-base.if",
      2.2,
      [560, 0],
      {
        conditions: {
          options: { caseSensitive: true, leftValue: "", typeValidation: "strict", version: 2 },
          conditions: [
            {
              id: "cond-valid",
              leftValue: "={{ $json.valid }}",
              rightValue: "",
              operator: { type: "boolean", operation: "true", singleValue: true },
            },
          ],
          combinator: "and",
        },
        options: {},
      },
    ),
    codeNode("c1a1b1d1-4444-4444-8444-444444444444", "Log notification", "verify-request.js", [840, -80]),
    node(
      "c1a1b1d1-5555-4555-8555-555555555555",
      "Respond OK",
      "n8n-nodes-base.respondToWebhook",
      1.1,
      [1100, -80],
      {
        respondWith: "json",
        responseBody: "={{ JSON.stringify({ ok: true }) }}",
        options: { responseCode: 200 },
      },
    ),
    node(
      "c1a1b1d1-6666-4666-8666-666666666666",
      "Respond unauthorized",
      "n8n-nodes-base.respondToWebhook",
      1.1,
      [840, 140],
      {
        respondWith: "json",
        responseBody: "={{ JSON.stringify({ ok: false, error: $json.reason }) }}",
        options: { responseCode: 401 },
      },
    ),
    node(
      "c1a1b1d1-7777-4777-8777-777777777777",
      "Note",
      "n8n-nodes-base.stickyNote",
      1,
      [-40, 260],
      {
        content:
          "After import, open Workflow settings and set Error workflow to LendLoop Error Handler. Secrets come from $env, not from this file. Activate the workflow, then set Convex N8N_WEBHOOK_URL to the production URL ending in /webhook/lendloop-request.",
        width: 460,
        height: 160,
      },
    ),
  ],
  connections: requestConnections,
  pinData: {},
  meta: { templateCredsSetupCompleted: false },
};

// The log node should pass the notification through, not re-verify.
requestWorkflow.nodes.find((item) => item.name === "Log notification").parameters.jsCode =
  "const item = $input.first().json;\nreturn [{ json: item }];";

const overdueConnections = {};
connect(overdueConnections, "Every day", "Sign overdue request");
connect(overdueConnections, "Sign overdue request", "Fetch overdue loans");
connect(overdueConnections, "Fetch overdue loans", "Expand loans");
connect(overdueConnections, "Expand loans", "Log reminder");
connect(overdueConnections, "Log reminder", "Sign reminder write-back");
connect(overdueConnections, "Sign reminder write-back", "Write reminder");
connect(overdueConnections, "Write reminder", "Check write-back");

const overdueWorkflow = {
  name: "LendLoop Overdue Reminders",
  active: false,
  settings: { executionOrder: "v1", timezone: "UTC" },
  nodes: [
    node(
      "c2a2b2d2-1111-4111-8111-111111111111",
      "Every day",
      "n8n-nodes-base.scheduleTrigger",
      1.2,
      [0, 0],
      {
        rule: {
          interval: [{ field: "days", daysInterval: 1, triggerAtHour: 15, triggerAtMinute: 0 }],
        },
      },
    ),
    codeNode("c2a2b2d2-2222-4222-8222-222222222222", "Sign overdue request", "sign-overdue.js", [260, 0]),
    httpNode("c2a2b2d2-3333-4333-8333-333333333333", "Fetch overdue loans", [520, 0]),
    codeNode("c2a2b2d2-4444-4444-8444-444444444444", "Expand loans", "expand-loans.js", [780, 0]),
    codeNode("c2a2b2d2-5555-4555-8555-555555555555", "Log reminder", "log-reminder.js", [1040, 0]),
    codeNode("c2a2b2d2-6666-4666-8666-666666666666", "Sign reminder write-back", "sign-reminder.js", [1300, 0]),
    httpNode("c2a2b2d2-7777-4777-8777-777777777777", "Write reminder", [1560, 0]),
    codeNode("c2a2b2d2-8888-4888-8888-888888888888", "Check write-back", "check-writeback.js", [1820, 0]),
    node(
      "c2a2b2d2-9999-4999-8999-999999999999",
      "Note",
      "n8n-nodes-base.stickyNote",
      1,
      [0, 220],
      {
        content:
          "Runs at 15:00 UTC (07:00 America/Los_Angeles). Convex decides which loans are overdue using LENDLOOP_TIMEZONE. HTTP nodes retry 3 times. Set the error workflow to LendLoop Error Handler so a failed run stays visible. The reminder log is a mock notification; swap in an email node with a credential you create in n8n if you want real mail.",
        width: 520,
        height: 180,
      },
    ),
  ],
  connections: overdueConnections,
  pinData: {},
  meta: { templateCredsSetupCompleted: false },
};

const errorConnections = {};
connect(errorConnections, "Error Trigger", "Sign failure report");
connect(errorConnections, "Sign failure report", "Report failure");

const errorWorkflow = {
  name: "LendLoop Error Handler",
  active: false,
  settings: { executionOrder: "v1" },
  nodes: [
    node(
      "c3a3b3d3-1111-4111-8111-111111111111",
      "Error Trigger",
      "n8n-nodes-base.errorTrigger",
      1,
      [0, 0],
      {},
    ),
    codeNode("c3a3b3d3-2222-4222-8222-222222222222", "Sign failure report", "sign-failure.js", [280, 0]),
    httpNode("c3a3b3d3-3333-4333-8333-333333333333", "Report failure", [560, 0]),
    node(
      "c3a3b3d3-4444-4444-8444-444444444444",
      "Note",
      "n8n-nodes-base.stickyNote",
      1,
      [0, 220],
      {
        content:
          "Do not set an error workflow on this workflow, or a reporting failure will call itself. The execution list still shows the failure if the write-back cannot be signed. The message stored in Convex is truncated and long hex strings are left to Convex to redact.",
        width: 480,
        height: 150,
      },
    ),
  ],
  connections: errorConnections,
  pinData: {},
  meta: { templateCredsSetupCompleted: false },
};

const outDir = join(root, "workflows");
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "request-notification.json"), JSON.stringify(requestWorkflow, null, 2) + "\n");
writeFileSync(join(outDir, "overdue-reminders.json"), JSON.stringify(overdueWorkflow, null, 2) + "\n");
writeFileSync(join(outDir, "error-handler.json"), JSON.stringify(errorWorkflow, null, 2) + "\n");
console.log("wrote n8n/workflows");
