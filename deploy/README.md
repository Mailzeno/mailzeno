# Self-hosting MailZeno with Docker

This runs the web app (`mailzeno.dev`), the docs (`docs.mailzeno.dev`), a
PostgreSQL database and a Caddy reverse proxy (automatic HTTPS) in Docker on
a single Linux server. Authentication runs in-process against the bundled
database, so the stack is fully self-contained.
Recommended server size: 2+ CPU cores and 4+ GB RAM (ARM or x86 both work).

## 1. Prepare the server

1. Provision a Linux server with your cloud provider of choice, in a region
   close to your users.
2. Recommended configuration:
   - Image: **Ubuntu 24.04 LTS** (ARM64 or x86_64)
   - Size: 2+ CPU cores, 4+ GB RAM, 40+ GB disk
   - Add your SSH public key
3. Note the server's **public IP address**.

## 2. Open ports 80 and 443

Two places, both required:

1. **Cloud firewall / security group:** allow inbound TCP traffic from
   `0.0.0.0/0` on ports `80` and `443` (port `22` is usually already open
   for SSH).
2. **On the server** (some Ubuntu images block ports with iptables):

   ```bash
   sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
   sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
   sudo netfilter-persistent save
   ```

## 3. Install Docker

```bash
ssh ubuntu@<SERVER_PUBLIC_IP>
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER
# log out and back in so the group applies
docker --version && docker compose version
```

## 4. Clone and configure

```bash
git clone https://github.com/Mailzeno/mailzeno.git
cd mailzeno
cp .env.production.example .env.production
nano .env.production   # fill in values from your current deployment
```

Important: `NEXT_PUBLIC_*` values are baked into the client bundle during the
Docker build, so changing them later requires a rebuild
(`docker compose up -d --build`), not just a restart.

Set `POSTGRES_PASSWORD` (used by the bundled PostgreSQL service) and
`BETTER_AUTH_SECRET` (a long random string, e.g. `openssl rand -base64 32`)
in `.env.production`. The web service receives its `DATABASE_URL` from
`docker-compose.yml`. To enable Google or GitHub sign-in, also set the
corresponding OAuth client credentials and register the redirect URI
`https://mailzeno.dev/api/auth/callback/google` (or `.../github`) with the
provider. Password reset emails are sent through the optional `SYSTEM_SMTP_*`
mailer settings.

## 5. Initialize the database

On first install, create the authentication tables and apply the
application schema before starting the web service:

```bash
docker compose up -d db
# Authentication tables (Better Auth schema)
docker compose run --rm \
  -e DATABASE_URL=postgresql://mailzeno:$POSTGRES_PASSWORD@db:5432/mailzeno \
  web npx @better-auth/cli migrate --yes
# Application schema
docker compose exec -T db psql -U mailzeno -d mailzeno \
  < apps/web/migrations/0001_init.sql
```

(`$POSTGRES_PASSWORD` refers to the value from `.env.production` — export it
in your shell first, or substitute it directly.)

## 6. Start

```bash
docker compose up -d --build
docker compose ps
docker compose logs -f web
```

The first build takes a few minutes. The web container is not exposed
publicly; check it from inside with
`docker compose exec web wget -qO- http://127.0.0.1:3000/ | head`.

## 7. Point the domain (Cloudflare DNS)

In Cloudflare DNS for `mailzeno.dev`, set A records to the server public IP:

| Type | Name  | Content            |
|------|-------|--------------------|
| A    | `@`   | `<SERVER_PUBLIC_IP>` |
| A    | `www` | `<SERVER_PUBLIC_IP>` |
| A    | `docs`| `<SERVER_PUBLIC_IP>` |

Recommended order:

1. Start with **DNS only** (grey cloud). Caddy will obtain Let's Encrypt
   certificates automatically once DNS resolves to the server.
2. Verify `https://mailzeno.dev` and `https://docs.mailzeno.dev` load.
3. Optionally enable the Cloudflare proxy (orange cloud) afterwards and set
   SSL/TLS mode to **Full (strict)**.

Keep the previous deployment running until the new one is verified, then
switch the domain over. Rollback = point the A records back to the previous
host.

Also update anything that hardcodes the old host: Google OAuth redirect URIs
already use `https://mailzeno.dev/...`, so they keep working unchanged.

## 8. Daily cleanup job

The app exposes `/api/internal/cleanup`, which should be called daily at
03:00 UTC. Schedule it with a host crontab on the server:

```bash
crontab -e
# add (replace the secret with your CRON_SECRET value):
0 3 * * * curl -fsS -H "Authorization: Bearer YOUR_CRON_SECRET" https://mailzeno.dev/api/internal/cleanup
```

## 9. Updating

```bash
cd ~/mailzeno
git pull
docker compose up -d --build
docker image prune -f
```

Or add this GitHub Actions workflow as `.github/workflows/deploy.yml` in the
repo, plus repository secrets `DEPLOY_HOST` (server IP), `DEPLOY_USER` (e.g.
`ubuntu`) and `DEPLOY_SSH_KEY` (private key whose public key is on the
server) — then every push to `main` deploys automatically over SSH:

```yaml
name: Deploy to server
on:
  push:
    branches: [main]
jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - name: Deploy over SSH
        uses: appleboy/ssh-action@v1
        with:
          host: ${{ secrets.DEPLOY_HOST }}
          username: ${{ secrets.DEPLOY_USER }}
          key: ${{ secrets.DEPLOY_SSH_KEY }}
          script: |
            cd ~/mailzeno
            git pull
            docker compose up -d --build
            docker image prune -f
```

## 10. Backups

- App data lives in the bundled PostgreSQL service (`pgdata` Docker
  volume). Schedule regular logical backups, for example:
  `docker compose exec -T db pg_dump -U mailzeno mailzeno > backup.sql`,
  and store them off-server.
- Back up `.env.production` somewhere safe (password manager); it is the only
  irreplaceable file on the server.
- Caddy certificates live in the `caddy_data` Docker volume; they can be
  re-issued automatically, so losing them is not critical.
- Enable automated server snapshots/backups with your cloud provider.

## Notes

- The server is a single point of failure; `restart: unless-stopped` brings
  the stack back after reboots and crashes.
- Keep Ubuntu updated: `sudo apt update && sudo apt upgrade -y` monthly.
- Monitor uptime and disk usage, and review Docker logs periodically.
