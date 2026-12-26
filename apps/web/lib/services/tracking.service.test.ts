import assert from "node:assert/strict";
import test from "node:test";
import {
  applyTrackingToHtml,
  decodeClickTarget,
  encodeClickTarget,
  generateTrackingToken,
  hashTrackingToken,
  injectTrackingPixel,
  normalizeTracking,
  rewriteLinksForTracking,
  signClickUrl,
  validateTrackingInput,
  verifyClickUrl,
} from "./tracking.service.ts";

const KEY = "test-signing-key";
const BASE = "https://mailzeno.dev";

test("tokens are unguessable and only the hash is stored", () => {
  const token = generateTrackingToken();
  assert.ok(token.length >= 32);
  assert.notEqual(token, generateTrackingToken());
  assert.match(hashTrackingToken(token), /^[0-9a-f]{64}$/);
  assert.notEqual(hashTrackingToken(token), token);
});

test("normalizeTracking defaults on and supports opt-out", () => {
  assert.deepEqual(normalizeTracking(undefined), { opens: true, clicks: true });
  assert.deepEqual(normalizeTracking(true), { opens: true, clicks: true });
  assert.deepEqual(normalizeTracking(false), { opens: false, clicks: false });
  assert.deepEqual(normalizeTracking({ clicks: false }), {
    opens: true,
    clicks: false,
  });
  assert.equal(validateTrackingInput(false), null);
  assert.equal(validateTrackingInput({ opens: true }), null);
  assert.match(validateTrackingInput("yes")!, /boolean/);
  assert.match(validateTrackingInput({ opens: "yes" })!, /boolean/);
});

test("pixel is injected before </body> or appended", () => {
  const token = generateTrackingToken();
  const withBody = injectTrackingPixel({
    html: "<html><body><p>Hi</p></body></html>",
    token,
    baseUrl: BASE,
  });
  assert.ok(
    withBody.indexOf(`/api/track/open/${token}`) <
      withBody.indexOf("</body>"),
  );
  const fragment = injectTrackingPixel({
    html: "<p>Hi</p>",
    token,
    baseUrl: BASE,
  });
  assert.ok(fragment.endsWith("/>"));
  assert.ok(fragment.includes(`/api/track/open/${token}`));
});

test("links are rewritten through the signed redirect", () => {
  const token = generateTrackingToken();
  const html =
    '<a href="https://example.com/pricing?a=1&amp;b=2">Pricing</a> ' +
    "<a href='http://example.com/docs'>Docs</a>";
  const out = rewriteLinksForTracking({ html, token, baseUrl: BASE, key: KEY });
  assert.ok(!out.includes('href="https://example.com'));
  assert.ok(out.includes(`${BASE}/api/track/click/${token}?u=`));

  // The encoded target round-trips and the signature verifies.
  const match = out.match(/\?u=([^&"]+)&amp;s=([^"]+)/);
  assert.ok(match);
  const url = decodeClickTarget(match[1]);
  assert.equal(url, "https://example.com/pricing?a=1&b=2");
  assert.equal(verifyClickUrl(token, url!, match[2], KEY), true);
});

test("non-http links and anchors are left untouched", () => {
  const token = generateTrackingToken();
  const html =
    '<a href="mailto:hi@example.com">Mail</a>' +
    '<a href="tel:+911234567890">Call</a>' +
    '<a href="#section">Jump</a>' +
    '<a href="javascript:alert(1)">Nope</a>' +
    '<a href="/relative">Relative</a>';
  assert.equal(
    rewriteLinksForTracking({ html, token, baseUrl: BASE, key: KEY }),
    html,
  );
});

test("already-tracked links are not rewritten again", () => {
  const token = generateTrackingToken();
  const html = `<a href="${BASE}/api/track/click/abc?u=x&amp;s=y">Tracked</a>`;
  assert.equal(
    rewriteLinksForTracking({ html, token, baseUrl: BASE, key: KEY }),
    html,
  );
});

test("click signatures reject tampering and other tokens", () => {
  const token = generateTrackingToken();
  const url = "https://example.com/offer";
  const signature = signClickUrl(token, url, KEY)!;
  assert.equal(verifyClickUrl(token, url, signature, KEY), true);
  assert.equal(
    verifyClickUrl(token, "https://evil.example.com/", signature, KEY),
    false,
  );
  assert.equal(
    verifyClickUrl(generateTrackingToken(), url, signature, KEY),
    false,
  );
  assert.equal(verifyClickUrl(token, url, "garbage", KEY), false);
  assert.equal(verifyClickUrl(token, url, signature, "other-key"), false);
});

test("decodeClickTarget only allows http(s)", () => {
  assert.equal(
    decodeClickTarget(encodeClickTarget("https://example.com/x")),
    "https://example.com/x",
  );
  assert.equal(decodeClickTarget(encodeClickTarget("javascript:alert(1)")), null);
  assert.equal(decodeClickTarget("not-base64!!"), null);
});

test("applyTrackingToHtml honours per-send options", () => {
  const token = generateTrackingToken();
  const html = '<p>Hi</p><a href="https://example.com">Go</a>';
  const opensOnly = applyTrackingToHtml({
    html,
    token,
    options: { opens: true, clicks: false },
    baseUrl: BASE,
    key: KEY,
  });
  assert.ok(opensOnly.includes("/api/track/open/"));
  assert.ok(opensOnly.includes('href="https://example.com"'));

  const clicksOnly = applyTrackingToHtml({
    html,
    token,
    options: { opens: false, clicks: true },
    baseUrl: BASE,
    key: KEY,
  });
  assert.ok(!clicksOnly.includes("/api/track/open/"));
  assert.ok(clicksOnly.includes("/api/track/click/"));
});
