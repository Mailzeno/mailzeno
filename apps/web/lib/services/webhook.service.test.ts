import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import {
  buildWebhookPayload,
  deliverWebhook,
  generateWebhookSecret,
  signWebhookPayload,
  validateWebhookEvents,
  validateWebhookUrl,
  verifyWebhookSignature,
} from "./webhook.service.ts";

test("generateWebhookSecret returns a whsec_ secret", () => {
  const secret = generateWebhookSecret();
  assert.match(secret, /^whsec_[0-9a-f]{64}$/);
  assert.notEqual(secret, generateWebhookSecret());
});

test("signatures verify and tampering is rejected", () => {
  const secret = generateWebhookSecret();
  const body = JSON.stringify({ type: "email.sent" });
  const header = signWebhookPayload(secret, body);
  assert.equal(verifyWebhookSignature(secret, body, header), true);
  assert.equal(verifyWebhookSignature(secret, `${body} `, header), false);
  assert.equal(
    verifyWebhookSignature(generateWebhookSecret(), body, header),
    false,
  );
  assert.equal(verifyWebhookSignature(secret, body, "garbage"), false);
});

test("stale signatures are rejected", () => {
  const secret = generateWebhookSecret();
  const body = "{}";
  const old = Math.floor(Date.now() / 1000) - 3600;
  const header = signWebhookPayload(secret, body, old);
  assert.equal(verifyWebhookSignature(secret, body, header), false);
});

test("validateWebhookUrl enforces public https URLs", () => {
  assert.equal(validateWebhookUrl("https://example.com/hooks"), null);
  assert.equal(validateWebhookUrl("https://hooks.example.com:8443/x?y=1"), null);
  assert.match(validateWebhookUrl("http://example.com/hooks")!, /https/);
  assert.match(validateWebhookUrl("https://localhost/hooks")!, /public/);
  assert.match(validateWebhookUrl("https://127.0.0.1/hooks")!, /public/);
  assert.match(validateWebhookUrl("https://10.0.0.5/hooks")!, /public/);
  assert.match(validateWebhookUrl("https://192.168.1.1/hooks")!, /public/);
  assert.match(validateWebhookUrl("https://[::1]/hooks")!, /public/);
  assert.match(validateWebhookUrl("https://user:pass@example.com/")!, /credentials/);
  assert.match(validateWebhookUrl("not a url")!, /valid URL/);
  assert.match(validateWebhookUrl("")!, /required/);
});

test("validateWebhookEvents only allows emitted events", () => {
  assert.equal(validateWebhookEvents(["email.sent"]), null);
  assert.equal(validateWebhookEvents(["email.sent", "email.failed"]), null);
  assert.match(validateWebhookEvents([])!, /at least one/);
  assert.equal(validateWebhookEvents(["email.opened", "email.clicked"]), null);
  assert.match(validateWebhookEvents(["email.delivered"])!, /Unsupported/);
  assert.match(validateWebhookEvents("email.sent")!, /at least one/);
});

async function startReceiver(
  handler: (attempt: number) => number,
): Promise<{
  url: string;
  requests: { headers: Record<string, string | string[] | undefined>; body: string }[];
  close: () => Promise<void>;
}> {
  const requests: { headers: Record<string, string | string[] | undefined>; body: string }[] = [];
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk) => chunks.push(chunk as Buffer));
    req.on("end", () => {
      requests.push({
        headers: req.headers,
        body: Buffer.concat(chunks).toString("utf8"),
      });
      res.statusCode = handler(requests.length);
      res.end("ok");
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  return {
    url: `http://127.0.0.1:${address.port}/hooks`,
    requests,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

test("deliverWebhook posts a verifiable signed payload", async () => {
  const receiver = await startReceiver(() => 200);
  try {
    const secret = generateWebhookSecret();
    const payload = buildWebhookPayload("email.sent", {
      message_id: "msg_1",
      to: ["user@example.com"],
      subject: "Hello",
      status: "sent",
    });
    const result = await deliverWebhook({
      url: receiver.url,
      secret,
      payload,
      deliveryId: "delivery-1",
      skipHostCheck: true,
    });
    assert.equal(result.status, "succeeded");
    assert.equal(result.attempts, 1);
    assert.equal(receiver.requests.length, 1);
    const request = receiver.requests[0];
    assert.equal(request.headers["x-mailzeno-event"], "email.sent");
    assert.equal(request.headers["x-mailzeno-delivery"], "delivery-1");
    assert.equal(
      verifyWebhookSignature(
        secret,
        request.body,
        String(request.headers["x-mailzeno-signature"]),
      ),
      true,
    );
    assert.deepEqual(JSON.parse(request.body), payload);
  } finally {
    await receiver.close();
  }
});

test("deliverWebhook retries 5xx and succeeds", async () => {
  const receiver = await startReceiver((attempt) => (attempt < 3 ? 500 : 200));
  try {
    const result = await deliverWebhook({
      url: receiver.url,
      secret: generateWebhookSecret(),
      payload: buildWebhookPayload("webhook.test", {}),
      deliveryId: "delivery-2",
      skipHostCheck: true,
    });
    assert.equal(result.status, "succeeded");
    assert.equal(result.attempts, 3);
    assert.equal(receiver.requests.length, 3);
  } finally {
    await receiver.close();
  }
});

test("deliverWebhook does not retry 4xx", async () => {
  const receiver = await startReceiver(() => 400);
  try {
    const result = await deliverWebhook({
      url: receiver.url,
      secret: generateWebhookSecret(),
      payload: buildWebhookPayload("webhook.test", {}),
      deliveryId: "delivery-3",
      skipHostCheck: true,
    });
    assert.equal(result.status, "failed");
    assert.equal(result.attempts, 1);
    assert.equal(receiver.requests.length, 1);
  } finally {
    await receiver.close();
  }
});

test("deliverWebhook blocks non-public hosts without skipHostCheck", async () => {
  const result = await deliverWebhook({
    url: "https://127.0.0.1/hooks",
    secret: generateWebhookSecret(),
    payload: buildWebhookPayload("webhook.test", {}),
    deliveryId: "delivery-4",
  });
  assert.equal(result.status, "failed");
  assert.equal(result.attempts, 1);
});
