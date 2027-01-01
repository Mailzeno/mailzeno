/**
 * Starter templates are maintained in the database (system_templates)
 * and served through /api/templates/starter, so the catalogue can be
 * updated without a code change or redeploy.
 *
 * The same table also holds the platform's own system email templates
 * (welcome, password reset, usage alerts). Those are internal: they
 * must never appear in the dashboard catalogue or be copyable by
 * users, so every catalogue read excludes these slugs server-side.
 * When a new system email template is added, add its slug here.
 */
export const SYSTEM_TEMPLATE_SLUGS = [
  "welcome",
  "password-reset",
  "usage-limit-warning",
] as const;

export function isSystemTemplateSlug(slug: string | null | undefined): boolean {
  return (
    typeof slug === "string" &&
    (SYSTEM_TEMPLATE_SLUGS as readonly string[]).includes(slug)
  );
}

export function excludeSystemTemplates<T extends { slug: string }>(
  templates: T[],
): T[] {
  return templates.filter((template) => !isSystemTemplateSlug(template.slug));
}
export type StarterTemplate = {
  id: string;
  slug: string;
  name: string;
  subject: string;
  category:
    | "onboarding"
    | "security"
    | "marketing"
    | "business"
    | "transactional";
  body: string;
  variables?: string[];
};

export async function fetchStarterTemplates(): Promise<StarterTemplate[]> {
  const res = await fetch("/api/templates/starter");
  if (!res.ok) return [];
  const json = await res.json().catch(() => null);
  return Array.isArray(json?.data) ? json.data : [];
}
