import { describe, expect, it, vi } from "vitest";
import { MailZeno } from "../src/mailzeno";
import { MailZenoError } from "../src/errors";

const payload = {
  smtpId: "smtp_123",
  from: "sender@example.com",
  to: "user@example.com",
  subject: "Hello",
  html: "<p>Hello</p>",
};

function jsonResponse(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

describe("MailZeno client", () => {
  it("requires an API key", () => {
    expect(() => new MailZeno("")).toThrow(MailZenoError);
  });

  it("sends email with auth and idempotency headers", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(200, { success: true, messageId: "msg_1" }),
    );
    const client = new MailZeno("mz_test", {
      baseUrl: "https://api.example.com/",
      fetch: fetchMock as typeof fetch,
    });

    const result = await client.emails.send(payload, {
      idempotencyKey: "order-42",
    });

    expect(result).toEqual({ success: true, messageId: "msg_1" });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.example.com/v1/emails");
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer mz_test");
    expect(headers["Idempotency-Key"]).toBe("order-42");
    expect(JSON.parse(init.body as string)).toEqual(payload);
  });

  it("omits the idempotency header when no key is given", async () => {
    const fetchMock = vi.fn(async () => jsonResponse(200, { success: true }));
    const client = new MailZeno("mz_test", { fetch: fetchMock as typeof fetch });

    await client.emails.send(payload);

    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.headers as Record<string, string>).not.toHaveProperty(
      "Idempotency-Key",
    );
  });

  it("retries on 5xx and succeeds", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(503, { error: "unavailable" }))
      .mockResolvedValueOnce(jsonResponse(200, { success: true }));
    const client = new MailZeno("mz_test", {
      retries: 2,
      retryDelay: 1,
      fetch: fetchMock as typeof fetch,
    });

    await expect(client.emails.send(payload)).resolves.toEqual({ success: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not retry client errors and shapes the error", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(
        422,
        { error: "Invalid recipient", code: "VALIDATION_ERROR" },
        { "x-request-id": "req_9" },
      ),
    );
    const client = new MailZeno("mz_test", {
      retries: 3,
      retryDelay: 1,
      fetch: fetchMock as typeof fetch,
    });

    const error = await client.emails.send(payload).catch((e) => e);
    expect(error).toBeInstanceOf(MailZenoError);
    expect(error.message).toBe("Invalid recipient");
    expect(error.status).toBe(422);
    expect(error.code).toBe("VALIDATION_ERROR");
    expect(error.requestId).toBe("req_9");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("gives up after exhausting retries on network errors", async () => {
    const fetchMock = vi.fn(async () => {
      throw new Error("socket hang up");
    });
    const client = new MailZeno("mz_test", {
      retries: 1,
      retryDelay: 1,
      fetch: fetchMock as typeof fetch,
    });

    await expect(client.emails.send(payload)).rejects.toThrow("Network error");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
