/**
 * Starter templates are maintained in the database (system_templates)
 * and served through /api/templates/starter, so the catalogue can be
 * updated without a code change or redeploy.
 */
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
