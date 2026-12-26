import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

function startMockApi() {
  const requests = [];
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      requests.push({
        method: req.method,
        url: req.url,
        authorization: req.headers.authorization,
        body: body ? JSON.parse(body) : null,
      });
      res.setHeader("Content-Type", "application/json");
      if (req.url === "/api/health") {
        res.end(JSON.stringify({ status: "ok", service: "mailzeno-api" }));
      } else if (req.url === "/api/v1/emails") {
        res.end(JSON.stringify({ success: true, messageId: "mock-message-1" }));
      } else {
        res.statusCode = 404;
        res.end(JSON.stringify({ error: "Not found" }));
      }
    });
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () =>
      resolve({ server, requests, port: server.address().port }),
    );
  });
}

function rpcClient(child) {
  let buffer = "";
  const pending = new Map();
  child.stdout.on("data", (chunk) => {
    buffer += chunk.toString();
    let index;
    while ((index = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, index).trim();
      buffer = buffer.slice(index + 1);
      if (!line) continue;
      const message = JSON.parse(line);
      if (message.id !== undefined && pending.has(message.id)) {
        pending.get(message.id)(message);
        pending.delete(message.id);
      }
    }
  });
  let nextId = 1;
  return {
    request(method, params) {
      const id = nextId++;
      return new Promise((resolve) => {
        pending.set(id, resolve);
        child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
      });
    },
    notify(method, params) {
      child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method, params }) + "\n");
    },
  };
}

test("MCP server lists tools and sends email through the API", async () => {
  const mock = await startMockApi();
  const child = spawn("node", [path.join(root, "dist/index.js")], {
    env: {
      ...process.env,
      MAILZENO_API_KEY: "test-api-key",
      MAILZENO_BASE_URL: `http://127.0.0.1:${mock.port}`,
    },
    stdio: ["pipe", "pipe", "pipe"],
  });
  try {
    const client = rpcClient(child);
    const init = await client.request("initialize", {
      protocolVersion: "2024-11-05",
      capabilities: {},
      clientInfo: { name: "mailzeno-mcp-test", version: "0.0.0" },
    });
    assert.equal(init.result.serverInfo.name, "mailzeno");
    client.notify("notifications/initialized", {});

    const tools = await client.request("tools/list", {});
    const names = tools.result.tools.map((tool) => tool.name).sort();
    assert.deepEqual(names, ["check_health", "send_email", "send_template_email"]);

    const sent = await client.request("tools/call", {
      name: "send_email",
      arguments: {
        from: "Acme <hello@acme.com>",
        to: "user@example.com",
        subject: "Hello from MCP",
        text: "Sent through the MailZeno MCP server test.",
        attachments: [
          { filename: "note.txt", content: Buffer.from("hi").toString("base64") },
        ],
      },
    });
    assert.ok(!sent.result.isError, JSON.stringify(sent.result));
    assert.match(sent.result.content[0].text, /mock-message-1/);

    const emailRequest = mock.requests.find((r) => r.url === "/api/v1/emails");
    assert.equal(emailRequest.authorization, "Bearer test-api-key");
    assert.equal(emailRequest.body.subject, "Hello from MCP");
    assert.equal(emailRequest.body.attachments[0].filename, "note.txt");

    const health = await client.request("tools/call", {
      name: "check_health",
      arguments: {},
    });
    assert.ok(!health.result.isError, JSON.stringify(health.result));
    assert.match(health.result.content[0].text, /"status": "ok"/);
  } finally {
    child.kill();
    mock.server.close();
  }
});

test("MCP server refuses to start without an API key", async () => {
  const child = spawn("node", [path.join(root, "dist/index.js")], {
    env: { ...process.env, MAILZENO_API_KEY: "" },
    stdio: ["pipe", "pipe", "pipe"],
  });
  let stderr = "";
  child.stderr.on("data", (chunk) => (stderr += chunk.toString()));
  const code = await new Promise((resolve) => child.on("close", resolve));
  assert.equal(code, 1);
  assert.match(stderr, /MAILZENO_API_KEY is not set/);
});
