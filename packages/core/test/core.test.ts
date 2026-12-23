import { afterEach, describe, expect, it, vi } from "vitest";
import { retry } from "../src/retry/retry-queue";
import { interpolate } from "../src/render/interpolate";
import {
  MailZenoError,
  SMTPAuthError,
  ValidationError,
} from "../src/errors";

afterEach(() => {
  vi.useRealTimers();
});

describe("retry", () => {
  it("returns the result on first success", async () => {
    const fn = vi.fn(async () => "ok");
    await expect(retry(fn)).resolves.toBe("ok");
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("retries transient SMTP 4xx errors with backoff", async () => {
    vi.useFakeTimers();
    const fn = vi
      .fn()
      .mockRejectedValueOnce({ responseCode: 451 })
      .mockResolvedValueOnce("sent");

    const promise = retry(fn, 3);
    await vi.runAllTimersAsync();

    await expect(promise).resolves.toBe("sent");
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("does not retry permanent SMTP 5xx errors", async () => {
    const fn = vi.fn(async () => {
      throw { responseCode: 550 };
    });
    await expect(retry(fn, 3)).rejects.toEqual({ responseCode: 550 });
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("throws the last error after exhausting attempts", async () => {
    vi.useFakeTimers();
    const fn = vi.fn(async () => {
      throw { code: "ETIMEDOUT" };
    });

    const promise = retry(fn, 2);
    const assertion = expect(promise).rejects.toEqual({ code: "ETIMEDOUT" });
    await vi.runAllTimersAsync();

    await assertion;
    expect(fn).toHaveBeenCalledTimes(2);
  });
});

describe("interpolate", () => {
  it("replaces variables and blanks missing ones", () => {
    expect(
      interpolate("Hello {{name}}, order {{orderId}} {{missing}}", {
        name: "Ada",
        orderId: 42,
      }),
    ).toBe("Hello Ada, order 42 ");
  });

  it("returns content unchanged without variables", () => {
    expect(interpolate("Hello {{name}}")).toBe("Hello {{name}}");
    expect(interpolate(undefined, { name: "Ada" })).toBeUndefined();
  });
});

describe("errors", () => {
  it("shapes typed errors with codes and status", () => {
    const validation = new ValidationError("bad input");
    expect(validation).toBeInstanceOf(MailZenoError);
    expect(validation.code).toBe("VALIDATION_ERROR");
    expect(validation.statusCode).toBe(400);

    const auth = new SMTPAuthError("denied");
    expect(auth.code).toBe("SMTP_AUTH_ERROR");
    expect(auth.statusCode).toBe(401);
  });
});
