# Self-hosting MailZeno on Oracle Cloud (Always Free)

This runs the web app (`mailzeno.dev`), the docs (`docs.mailzeno.dev`) and a
Caddy reverse proxy (automatic HTTPS) in Docker on one small VM. The Oracle
Always Free ARM shape (2 OCPU / 12 GB RAM) is more than enough.

## 1. Create the Oracle VM

1. Sign up at <https://www.oracle.com/cloud/free/> (card verification, no charge).
   Pick the home region closest to your users — it cannot be changed later.
2. Compute → Instances → Create instance:
   - Image: **Ubuntu 24.04** (aarch64)
   - Shape: **VM.Standard.A1.Flex**, 2 OCPUs, 12 GB memory
   - Add your SSH public key
   - If you get "Out of host capacity", retry later or try another
     availability domain — this is common on the free ARM shape.
3. Note the instance's **public IP**.

## 2. Open ports 80 and 443

Two places, both required:

1. **OCI console:** Networking → Virtual Cloud Networks → your VCN →
   Security Lists → Default Security List → Add Ingress Rules:
   source `0.0.0.0/0`, TCP, destination ports `80` and `443`
   (port `22` is usually already open for SSH).
2. **On the VM** (Ubuntu images on Oracle block ports with iptables):

   ```bash
   sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
   sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
   sudo netfilter-persistent save
   ```

## 3. Install Docker

```bash
ssh ubuntu@<VM_PUBLIC_IP>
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
nano .env.production   # paste values from Vercel -> Settings -> Environment Variables
```

Important: `NEXT_PUBLIC_*` values are baked into the client bundle during the
Docker build, so changing them later requires a rebuild
(`docker compose up -d --build`), not just a restart.

## 5. Start

```bash
docker compose up -d --build
docker compose ps
docker compose logs -f web
```

The first build on 2 OCPUs takes a few minutes. Test locally on the VM with
`curl -I http://127.0.0.1:3000` is not exposed publicly; instead check
`docker compose exec web wget -qO- http://127.0.0.1:3000/ | head`.

## 6. Point the domain (Cloudflare DNS)

In Cloudflare DNS for `mailzeno.dev`, set A records to the VM public IP:

| Type | Name  | Content       |
|------|-------|---------------|
| A    | `@`   | `<VM_PUBLIC_IP>` |
| A    | `www` | `<VM_PUBLIC_IP>` |
| A    | `docs`| `<VM_PUBLIC_IP>` |

Recommended order:

1. Start with **DNS only** (grey cloud). Caddy will obtain Let's Encrypt
   certificates automatically once DNS resolves to the VM.
2. Verify `https://mailzeno.dev` and `https://docs.mailzeno.dev` load.
3. Optionally enable the Cloudflare proxy (orange cloud) afterwards and set
   SSL/TLS mode to **Full (strict)**.

Keep the old Vercel deployment running until the new one is verified, then
remove the domain from Vercel. Rollback = point the A records back to Vercel.

Also update anything that hardcodes the old host: Google OAuth redirect URIs
already use `https://mailzeno.dev/...`, so they keep working unchanged.

## 7. Daily cleanup cron

Vercel Cron used to call `/api/internal/cleanup` daily at 03:00 UTC
(`apps/web/vercel.json`). Replace it with a host crontab on the VM:

```bash
crontab -e
# add (replace the secret with your CRON_SECRET value):
0 3 * * * curl -fsS -H "Authorization: Bearer YOUR_CRON_SECRET" https://mailzeno.dev/api/internal/cleanup
```

## 8. Updating

```bash
cd ~/mailzeno
git pull
docker compose up -d --build
docker image prune -f
```

Or add this GitHub Actions workflow as `.github/workflows/deploy.yml` in the
repo, plus repository secrets `DEPLOY_HOST` (VM IP), `DEPLOY_USER` (e.g.
`ubuntu`) and `DEPLOY_SSH_KEY` (private key whose public key is on the VM) —
then every push to `main` deploys automatically over SSH:

```yaml
name: Deploy to VM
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

## 9. Backups

- App data lives in Supabase, not on the VM — keep Supabase backups enabled.
- Back up `.env.production` somewhere safe (password manager); it is the only
  irreplaceable file on the VM.
- Caddy certificates live in the `caddy_data` Docker volume; they can be
  re-issued automatically, so losing them is not critical.
- Optionally enable OCI boot-volume backups (free tier includes 5 backups).

## Notes

- The VM is a single point of failure; `restart: unless-stopped` brings the
  stack back after reboots and crashes.
- Keep Ubuntu updated: `sudo apt update && sudo apt upgrade -y` monthly.
- Oracle may reclaim *idle* Always Free instances; a live website with real
  traffic is not idle.
