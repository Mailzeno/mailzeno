import { test } from "node:test";
import assert from "node:assert/strict";
import {
  renderSystemTemplate,
  limitWarningDue,
  escapeHtml,
  validateFeedbackText,
  FEEDBACK_MAX_LENGTH,
} from "./system-email.service.ts";

test("renders variables and blanks unknown ones", () => {
  assert.equal(
    renderSystemTemplate("Hi {{name}}, {{missing}}!", { name: "Harsh" }),
    "Hi Harsh, !",
  );
});

test("limit warning at 80 percent", () => {
  assert.equal(limitWarningDue(79, 100), false);
  assert.equal(limitWarningDue(80, 100), true);
  assert.equal(limitWarningDue(100, 100), true);
  assert.equal(limitWarningDue(10, 0), false);
});

test("escapes html in feedback text", () => {
  assert.equal(
    escapeHtml('<script>alert("x")</script> & \'y\''),
    "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;y&#39;",
  );
});

test("validates feedback text", () => {
  assert.deepEqual(validateFeedbackText("  great app  "), {
    ok: true,
    feedback: "great app",
  });
  assert.equal(validateFeedbackText("   ").ok, false);
  assert.equal(validateFeedbackText(undefined).ok, false);
  assert.equal(validateFeedbackText("x".repeat(FEEDBACK_MAX_LENGTH)).ok, true);
  assert.equal(validateFeedbackText("x".repeat(FEEDBACK_MAX_LENGTH + 1)).ok, false);
});
