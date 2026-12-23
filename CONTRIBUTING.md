# Contributing to MailZeno

Thank you for your interest in contributing to MailZeno 🚀

MailZeno follows an open-core model. Contributions are welcome for
the open-source components and documentation.

---

## Where You Can Contribute

We welcome improvements in:

- `packages/core`
- `packages/client`
- `apps/docs`
- Documentation clarity
- Bug fixes
- Performance improvements
- Developer experience enhancements

---

## Areas Maintained by Core Team

The following areas are maintained at the discretion of the MailZeno team:

- SaaS-layer business logic (`apps/web`)
- Abuse prevention systems
- Billing and subscription logic
- Infrastructure policies
- Security enforcement mechanisms

Pull requests in these areas may not be accepted.

---

## Development Setup

1. Fork and clone the repository.
2. Install dependencies in the directory you are changing (see
   Repository Layout below), for example:

```bash
cd packages/client
npm install
npm run build
```
---

## Guidelines

- Keep changes minimal and focused

- Follow existing code style

- Ensure TypeScript types are preserved

- Avoid breaking API behavior without discussion

- Open an issue before large changes
---

## Repository Layout

Each app and package manages its own dependencies and lockfile; there is
no root workspace install. Install dependencies inside the directory you
are working on:

| Directory         | What it is                          | Install                    |
| ----------------- | ----------------------------------- | -------------------------- |
| `packages/client` | Official JavaScript SDK (MIT)       | `npm install`              |
| `packages/core`   | SMTP engine (MIT)                   | `npm install`              |
| `apps/docs`       | Documentation site (MIT)            | `npm ci`                   |
| `apps/web`        | Hosted service application          | `npm ci`                   |

Common commands from the repository root delegate to the right directory:

```bash
npm run dev            # hosted service app (apps/web)
npm run dev:docs       # documentation site (apps/docs)
npm run build:packages # build packages/core and packages/client
npm run typecheck      # typecheck both packages
npm test               # run package tests
```

> Note: `apps/web` requires service credentials to run end to end (see
> `apps/web/.env.example`). Most contributions target `packages/` and
> `apps/docs`, which run without any credentials.

## Pull Request Process

1. Open an issue first for large changes or new features.
2. Create a branch from `main` using a descriptive name, for example
   `fix/sdk-retry-backoff` or `docs/quickstart-clarity`.
3. Keep each pull request focused on one change.
4. Use [Conventional Commits](https://www.conventionalcommits.org/)
   for commit messages and PR titles: `feat:`, `fix:`, `docs:`,
   `chore:`, `test:`, `ci:`.
5. Make sure typecheck and tests pass for the areas you touched, and
   update documentation when behavior or configuration changes.
6. Fill in the pull request template so reviewers can verify the change.

## Code Style

- TypeScript strict mode is enabled; preserve existing types.
- Formatting follows the repository Prettier configuration.
- Match the style of the surrounding code when in doubt.
