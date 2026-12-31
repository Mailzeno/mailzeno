/**
 * Public form URLs live on their own subdomain so shared form links stay
 * separate from the main website. Self-hosted deployments can point this at
 * their own host with NEXT_PUBLIC_FORMS_URL.
 */
export function getFormsBaseUrl(): string {
  const fromEnv = process.env.NEXT_PUBLIC_FORMS_URL;
  return (fromEnv || "https://forms.mailzeno.dev").replace(/\/$/, "");
}

export function getFormPublicUrl(slug: string): string {
  return `${getFormsBaseUrl()}/${slug}`;
}

export function getFormShortUrl(code: string): string {
  return `${getFormsBaseUrl()}/s/${code}`;
}
