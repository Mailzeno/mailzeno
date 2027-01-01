import { test } from "node:test";
import assert from "node:assert/strict";
import {
  SYSTEM_TEMPLATE_SLUGS,
  isSystemTemplateSlug,
  excludeSystemTemplates,
} from "./starter-templates.ts";

test("system email template slugs are recognised", () => {
  for (const slug of SYSTEM_TEMPLATE_SLUGS) {
    assert.equal(isSystemTemplateSlug(slug), true);
  }
  assert.equal(isSystemTemplateSlug("welcome"), true);
  assert.equal(isSystemTemplateSlug("password-reset"), true);
  assert.equal(isSystemTemplateSlug("usage-limit-warning"), true);
});

test("starter slugs are not treated as system templates", () => {
  assert.equal(isSystemTemplateSlug("invoice"), false);
  assert.equal(isSystemTemplateSlug("newsletter"), false);
  assert.equal(isSystemTemplateSlug(""), false);
  assert.equal(isSystemTemplateSlug(null), false);
  assert.equal(isSystemTemplateSlug(undefined), false);
});

test("catalogue filtering removes system templates and keeps starters", () => {
  const catalogue = [
    { slug: "welcome" },
    { slug: "invoice" },
    { slug: "password-reset" },
    { slug: "usage-limit-warning" },
    { slug: "order-confirmation" },
  ];
  assert.deepEqual(excludeSystemTemplates(catalogue), [
    { slug: "invoice" },
    { slug: "order-confirmation" },
  ]);
});
