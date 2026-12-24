# MailZeno Web Application

This directory contains the official MailZeno SaaS dashboard application.

MailZeno follows an open-core model:
The core SMTP engine and SDK are open-source,
while this web application powers the official hosted service.

The web app powers the hosted MailZeno service available at:
https://mailzeno.dev

---

## Purpose

The web application provides:

- User authentication (email/password, Google and GitHub sign-in)
- API key management
- SMTP configuration management
- Email sending dashboard
- Usage tracking & rate limits
- Email logs and analytics
- AI-assisted email composition

This app integrates with the MailZeno Core engine (`@mailzeno/core`) and the public SDK (`@mailzeno/client`).

---

## Architecture Overview

- Framework: Next.js (App Router)
- Runtime: Node.js >= 18
- Database: PostgreSQL (managed backend or self-hosted Docker stack)
- Authentication: Better Auth (managed service or in-process for self-hosting)
- API-first design (versioned `/api/v1`)
- Redis-based rate limiting
- Encrypted SMTP credential storage (AES-256-GCM)

The core email engine lives inside `/packages/core`.

The public JavaScript SDK lives inside `/packages/client`.

---

## License & Usage

This directory contains the official MailZeno hosted SaaS implementation.

MailZeno follows an open-core model:
the core SMTP engine and SDK under `/packages` are licensed under the MIT License,
while this web application powers the official hosted service.

The SaaS layer is provided for transparency and educational purposes.

Commercial redistribution, resale, or operating a competing hosted service
based on this implementation is not permitted without explicit written permission
from the MailZeno team.

---

## Contribution Policy

Community contributions are welcome for:

- UI improvements
- Bug fixes
- Performance optimizations
- Developer experience improvements

However:

- SaaS-layer decisions
- Abuse-prevention systems
- Billing logic
- Infrastructure policies

are maintained at the core team's discretion.

Submitting a pull request does not guarantee acceptance.

---

## Development

To run locally:

1. Install dependencies
2. Configure environment variables
3. Run development server

```bash
npm install
npm run dev
```

---

## Environment Variables

Copy `.env.example` to `.env.local` and fill in real values. Never
commit `.env.local`. The full set of variables is:

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_APP_URL` | Public URL of the app |
| `NEXT_PUBLIC_FORMS_SDK_CDN_URL` | Forms SDK CDN URL |
| `DATABASE_URL` | PostgreSQL connection string (self-hosted deployments) |
| `BETTER_AUTH_SECRET` | Authentication secret (self-hosted deployments) |
| `NEXT_PUBLIC_AMPLIFY_BACKEND_URL` | Managed backend URL (managed deployments) |
| `NEXT_PUBLIC_AMPLIFY_BACKEND_PUBLISHABLE_KEY` | Managed backend publishable key (managed deployments) |
| `SMTP_SECRET_KEY` | Secret for SMTP credential handling |
| `API_KEY_PREFIX` | Prefix for generated API keys |
| `ENCRYPTION_KEY` | 32-byte hex key for credential encryption |
| `CRON_SECRET` | Secret for scheduled cleanup endpoints |
| `UPSTASH_REDIS_REST_URL` | Upstash Redis REST URL (rate limiting) |
| `UPSTASH_REDIS_REST_TOKEN` | Upstash Redis REST token |
| `RATE_LIMIT_TEST` | Rate-limit test toggle |
| `GROQ_API_KEY` | Groq API key (AI-assisted composition) |
| `GROQ_MODEL` | Groq model name |
| `MZ_API_KEY` | Internal MailZeno API key |
| `GOOGLE_SMTP_CLIENT_ID` | Google OAuth client for Gmail SMTP connect |
| `GOOGLE_SMTP_CLIENT_SECRET` | Google OAuth secret for Gmail SMTP connect |
| `GOOGLE_LOGIN_CLIENT_ID` | Google OAuth client for Login with Google |
| `GOOGLE_LOGIN_CLIENT_SECRET` | Google OAuth secret for Login with Google |
| `GITHUB_CLIENT_ID` | GitHub OAuth client for GitHub sign-in |
| `GITHUB_CLIENT_SECRET` | GitHub OAuth secret for GitHub sign-in |
| `SYSTEM_SMTP_HOST` | Optional system mailer host for authentication emails (self-hosted) |
| `SYSTEM_SMTP_PORT` | Optional system mailer port |
| `SYSTEM_SMTP_USER` | Optional system mailer username |
| `SYSTEM_SMTP_PASSWORD` | Optional system mailer password |
| `SYSTEM_SMTP_FROM` | Optional system mailer sender address |

For production self-hosting, see the root `.env.production.example` and
the [deployment guide](../../deploy/README.md).

---

## Security Notice

This repository includes infrastructure-level logic for authentication,
rate limiting, and SMTP encryption.

Do not deploy this application without properly securing:
- Environment variables
- API keys
- Redis configuration
- Database access controls and backups