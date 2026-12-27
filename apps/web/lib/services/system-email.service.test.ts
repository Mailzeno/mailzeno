import { test } from "node:test";
import assert from "node:assert/strict";
import { renderSystemTemplate, limitWarningDue } from "./system-email.service.ts";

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
