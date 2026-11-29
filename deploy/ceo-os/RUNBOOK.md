# CEO OS production runbook

These files prepare deployment; running them against the server needs a separate instruction.
Use WSL Ubuntu with Node **24.22.1**, npm **11.13.0** for builds and uploads. Docker runs
on the Ubuntu server only. Never copy Windows node_modules. This stack owns only project
`ceo-os`, `/srv/ceo-os`, `/etc/ceo-os`, its cron entry, and its nginx virtual host.

## Pre-flight

- Freeze the release copy after the other coding sessions finish. The Git SHA alone does
  not describe this uncommitted branch; retain the timestamped artifact and its checksum.
- Confirm DNS for `ceo.194.233.79.182.sslip.io`, available loopback port 3180, Docker
  29/Compose v5, host nginx, certbot, curl, openssl, gzip and flock.
- Review B3 agent/bootstrap/provider TODOs and B4/B5 reserved environment names. The
  minimal YAML parses, but does not claim the Strategy advisor is ready.
- Check `free -h`, `vmstat 1 5`, `swapon --show`, `df -h /srv /var/lib/docker`.
  Budget API 1400 MiB + Mongo 1200 MiB and extra installation/restore headroom. About
  3.6 GB available is tight: schedule work away from other apps' peaks.
- Have an existing trusted SSH host-key entry and administrative access. Examples use
  `root@194.233.79.182`; use the host's existing policy. A non-root upload account needs
  write access to `releases` and already-approved noninteractive sudo. Do not change sshd.
- Review artifact contents, keys, backup access, TLS and previous release availability.
  Do not edit ufw, other apps, global nginx settings or Docker daemon configuration.

## Build in the WSL Linux copy

Keep the Linux copy outside `/mnt/c` and `/mnt/e`. Sync only reviewed source, excluding
node_modules, `.env`, `.git`, uploads, images, logs and generated release archives.
Keep its Linux node_modules between builds. If the copy has no Git metadata, the tag is UTC time.

```bash
cd ~/ceo-os/build/LibreChat
bash deploy/ceo-os/build-artifact.sh
# On the first run, or when package-lock.json changes, the script runs npm ci.
# It records a hash under node_modules only after a successful install.
for script in deploy/ceo-os/*.sh; do bash -n "$script"; done
grep -l $'\r' deploy/ceo-os/*.sh  # must print nothing (exit 1 is expected)
tar -tzf deploy/ceo-os/artifacts/ceo-os-TAG.tar.gz | less
```

Always run the script with the matching Node version; it runs `npm run frontend` on every
build and verifies workspace exports, client output and the YAML. The archive has a
`manifests/` tree for installation and a `runtime/` tree containing built exports, necessary
legacy API JavaScript/templates, bootstrap CLI files, CEO configuration and public assets.
There are no package/client TypeScript sources, node_modules, real `.env`, tests or source maps.
Deployment scripts and placeholder templates travel beside the image build context.

## First-time server setup

Run these commands **on the server**, in a private administrative shell:

```bash
sudo install -d -m 700 /srv/ceo-os /srv/ceo-os/releases /srv/ceo-os/bootstrap /etc/ceo-os
sudo install -d -m 700 /srv/ceo-os/backups
sudo install -d -m 750 -o 1000 -g 1000 /srv/ceo-os/{uploads,images,logs}
```

From WSL, upload the reviewed bootstrap files (substitute your existing SSH key path):

```bash
scp -i ~/.ssh/ceo deploy/ceo-os/{.env.example,gen-secrets.sh,mongo-init.js,nginx-ceo.conf,cron.d} root@194.233.79.182:/srv/ceo-os/bootstrap/
scp -i ~/.ssh/ceo config/ceo-os/librechat.yaml root@194.233.79.182:/srv/ceo-os/bootstrap/
```

Back on the server:

```bash
sudo install -m 600 /srv/ceo-os/bootstrap/.env.example /srv/ceo-os/.env
sudo install -m 644 /srv/ceo-os/bootstrap/mongo-init.js /srv/ceo-os/mongo-init.js
sudo install -m 644 /srv/ceo-os/bootstrap/librechat.yaml /srv/ceo-os/librechat.yaml
sudo bash -c 'umask 077; bash /srv/ceo-os/bootstrap/gen-secrets.sh > /etc/ceo-os/generated.env'
sudoedit /srv/ceo-os/.env
```

Transfer the generated values from the private file into `.env`. Set the initial tag,
keep all JWT/CREDS keys persistent, and replace passwords **literally** in both Mongo URIs;
the template deliberately does not rely on nested dotenv substitution. Generated hex
passwords need no URI encoding. Quote any later provider key that contains shell/dotenv
special characters. Do not display, log, commit or upload the real `.env` in an artifact.

Create `/etc/ceo-os/mongo-backup.env`, root-owned mode 600, with one shell assignment:

```dotenv
MONGO_BACKUP_URI='mongodb://ceo_backup:REPLACE_BACKUP_PASSWORD@mongo:27017/LibreChat?authSource=admin'
```

Use the same generated backup password as `.env`. Remove `generated.env` after safely
recording the secret set in the administrator's secret manager. Mongo initialization creates
root in `admin`, app readWrite in `LibreChat`, and backup-only user in `admin`. Init scripts
run **only on an empty volume**; editing `.env` later does not rotate database passwords.
Never run `down -v` or delete the volume to fix authentication. Rotate users with authenticated
Mongo administration, then update the relevant env files together.

## Deploy and bootstrap the administrator

From WSL, replace TAG with the build script's exact output:

```bash
bash deploy/ceo-os/deploy.sh root@194.233.79.182 ~/.ssh/ceo TAG
```

The release path must be new. The script checks the checksum, uploads the archive, builds
`ceo-os-api:TAG` on the server with production dependencies only, validates Compose without
printing expanded secrets, backs up an already-running Mongo, starts the stack, and waits
for loopback and container health. A failed backup stops activation. Only successful
activation changes `current`, `current-tag` and `previous-tag`. An interrupted deploy may
leave containers on the attempted tag; inspect them and explicitly roll back before retrying.
Do not prune retained images/releases. No automatic rollback of database writes occurs.

On the server, use the current release's Compose file for administrative commands:

```bash
cd /srv/ceo-os
export CEO_OS_TAG=$(cat current-tag)
dc() { docker compose -p ceo-os --project-directory /srv/ceo-os --env-file /srv/ceo-os/.env -f /srv/ceo-os/current/deploy/ceo-os/docker-compose.yml "$@"; }
dc exec -w /app api node config/create-user.js
```

Create the first account in a private interactive terminal, choose a strong password and
mark the email verified. The repo grants ADMIN to the **first user in an empty single-tenant
database**. Never pass the password in argv; the repo's CLI prompts are visible, so do not
record this terminal. If users already exist, this command creates a normal user: use the
existing administrator's role workflow. Registration stays off. Enroll 2FA after HTTPS works.
B3 owns the separate service-author/managed-agent bootstrap; do not impersonate it with an
arbitrary manual Mongo update.

## Host nginx and HTTPS

After loopback health passes, install only this site:

```bash
sudo install -m 644 /srv/ceo-os/bootstrap/nginx-ceo.conf /etc/nginx/sites-available/ceo-os
sudo ln -s /etc/nginx/sites-available/ceo-os /etc/nginx/sites-enabled/ceo-os
sudo nginx -t
sudo systemctl reload nginx
sudo certbot --nginx -d ceo.194.233.79.182.sslip.io --redirect
sudo nginx -t
sudo systemctl reload nginx
sudo certbot renew --dry-run
```

Certbot adds TLS and HTTP-to-HTTPS redirection. Supply the operator's real email when prompted;
do not repeatedly request certificates. Verify only this site's config changed. All API routes
have buffering/cache/gzip off and 900-second read/send timeouts; assets get gzip, hashed Vite
assets get a year of immutable caching, and SPA HTML gets no-store. Upgrade headers support
WebSockets if a later feature needs them; current chat uses SSE. Public `/checkin/` and
`/api/strategy/public/` paths have logging off, no-store and no-referrer. B4 must still redact
application telemetry and keep tokens out of all browser RUM/replay; both are disabled here.

Before acceptance, verify HTTPS login + 2FA, owner/company isolation, Strategy readiness,
a real provider answer, incremental SSE in browser Network tools, reconnect, and invalid/
expired public links without recording tokens. `/health` only establishes local application
health; it does not prove provider or Strategy readiness. Observe 30 minutes under realistic
concurrency, record RSS/swap/restarts/latency, and compare other apps' health.

## Rollback, restart and logs

```bash
cat /srv/ceo-os/{current-tag,previous-tag}
sudo bash /srv/ceo-os/current/deploy/ceo-os/rollback.sh PREVIOUS_TAG
# In the dc shell defined above, refresh CEO_OS_TAG after rollback:
export CEO_OS_TAG=$(cat /srv/ceo-os/current-tag)
dc restart api
dc logs --tail 100 --follow api mongo
dc ps
docker stats --no-stream
```

Rollback requires the old release and image. It takes another backup and uses the old
Compose file, but retains the shared `.env`, YAML, uploads and database. Before changing
those shared files, save root-only copies and review compatibility with both images. Code
rollback cannot reverse migrations or incompatible data writes: stop and plan an explicit
database recovery if needed. Log commands may contain user content; keep them private.
The containers rotate json-file logs at 10 MB x 3; file transports are disabled.

## Daily backup and monthly restore test

After the first successful deployment:

```bash
sudo bash /srv/ceo-os/current/deploy/ceo-os/backup.sh
sudo install -m 644 /srv/ceo-os/bootstrap/cron.d /etc/cron.d/ceo-os-mongo
sudo bash /srv/ceo-os/current/deploy/ceo-os/restore-test.sh
```

Cron runs daily at 02:17 **in the server's cron timezone** (set the hour in this file if
the host uses a different timezone).
Keep 14 successful gzip archives in a mode-700 directory; failures leave a private diagnostic
file and return nonzero. Hook cron failures into the host's existing monitoring. Standalone
mongodump is not a cross-collection point-in-time snapshot during writes: quiesce writes for
a consistency-critical recovery backup. Store protected off-host copies through the existing
backup system; the supplied job creates local Mongo backups only. Back up `.env`, YAML and
uploads/images separately with access controls and encryption.

The restore test uses the newest archive, a fresh authenticated Mongo container, a random
**127.0.0.1** port and scratch DB `ceo_os_restore_test`; it prints collection count and
removes its container/volumes on exit. It never mounts production data. It needs up to
700 MiB extra RAM, so schedule it when the host has headroom. A zero collection count fails;
the count alone does not verify business invariants. Before real recovery, restore to scratch,
inspect records privately, stop API writes, preserve the current volume, and agree the data-loss
window. Never point the test at production or automatically restore over it.

## Memory pressure and provider keys

Use `free -h`, `vmstat 1 5`, `swapon --show`, `docker stats --no-stream` and the existing
host monitor. Check OOM status/restarts with `docker inspect --format
'{{.State.OOMKilled}} {{.RestartCount}}' CONTAINER_ID`. Stop an optional restore/build first
if swap activity rises. Do not disable swap, resize other apps, change the Docker daemon or
raise limits without measuring available memory. A deployment image install also needs disk
and memory headroom, even though there is no server-side TypeScript/client build.

### Configure the Aixing advisor on the active release

Use a private root terminal on the CEO OS host. Obtain the approved hostname and HTTPS
API base URL ending in `/v1` independently from the provider. Select a model enabled on
your account (`gpt-6-sol` or `gpt-6-luna`) and an existing non-demo service/admin author in
this tenant. If Quân sư exists, use its current author. Do not put the key in a command,
chat, ticket, or terminal recording. Run this after the API is healthy:

```bash
sudo python3 -I /srv/ceo-os/current/deploy/ceo-os/configure-aixing.py
```

The helper checks the mounted YAML and the author before prompting for the hidden key.
It changes five fields in the root-only CEO OS `.env`, recreates only its API container,
checks its effective configuration, then runs the managed-agent bootstrap. It refuses
other YAML layouts and does not rewrite them. On failure it restores the previous
`.env` and recreates the API. If an attempted bootstrap cannot be reconciled under the
old configuration, the helper stops the API for operator review; it never restores
the database. This procedure does not call the provider or transmit company content.

**Acceptance:** log in using a test account with an empty company. In a new Quân sư chat
ask a neutral question without attachments or web search (for example, “Hai cộng hai bằng
mấy?”). Confirm a completed, visible model answer. Health, a listed advisor and bootstrap
success do not establish key validity, quota, gateway availability or a working response stream.

The checked-in search stack is keenable/keenable/none and needs no search API keys.
Search queries and fetched URLs go to keenable.ai; disclose this before real owner use.
B4/B5's STRATEGY variables configure the public-link and website-fetch budgets.

## Managed Quân sư agent

Set `CEO_OS_AGENT_AUTHOR_EMAIL` to an existing service/admin account different from
`CEO_OS_DEMO_EMAIL`; the demo user must not own the agent. Configure
`CEO_OS_AGENT_PROVIDER` / `CEO_OS_AGENT_MODEL` (defaults: anthropic / claude-sonnet-5-5).
Supply the provider credential centrally. Use `CEO_OS_AGENT_TENANT_ID` for a tenant
partition and run once per tenant. The advisor prompt is baked into
`config/ceo-os/quan-su-prompt.md`; changing it requires a new image.

After deploying the freshly built API image, run this npm-free command:

```bash
dc exec -T api node config/ceo-os/bootstrap.js
```

Success prints agent id, prompt SHA-256, managed-field digest and write counts.
A second run must report `updated:false` and `grantsWritten:0`. Failure exits nonzero.
The author receives AGENT_OWNER; PUBLIC receives AGENT_VIEWER only. Unexpected grants,
expired grants, missing author or unconfigured provider stop bootstrap for operator
review. Correct those records deliberately before rerunning; output never includes keys.

The checked-in YAML enforces the `quan-su` modelSpec for new chats and uses
`keenable` search/scraping with `none` reranking, without search API-key fields. To
switch to Serper/Jina, change all three provider fields together and supply their keys. Validate with
`node deploy/ceo-os/validate-config.cjs` before restart. SEARCH_MAX_CONTENT_LENGTH
bounds search text; this fork does not support topResults/maxContentLength YAML keys.

## Demo showcase

Set `CEO_OS_DEMO_EMAIL` and `CEO_OS_DEMO_PASSWORD` in `/etc/ceo-os/demo.env`, owned by root with mode `0600`
(both required; password follows the local-login minimum, eight characters by default).
Keep these credentials out of the API service's `.env`/`env_file`; remove existing entries
and recreate `api` once if previously configured there. With the deployment Compose configuration
selected, run the one-off command below in the `dc` shell defined above:

```bash
set -a
. /etc/ceo-os/demo.env
set +a
dc exec -T -e CEO_OS_DEMO_EMAIL -e CEO_OS_DEMO_PASSWORD api node config/ceo-os/seed-demo.js
# Optional: refresh the case before a demo; replaces that company's edits.
dc exec -T -e CEO_OS_DEMO_EMAIL -e CEO_OS_DEMO_PASSWORD api node config/ceo-os/seed-demo.js --reset
unset CEO_OS_DEMO_EMAIL CEO_OS_DEMO_PASSWORD
```

The command creates a verified local USER, seeds the simulated Bao Bì Phú An case and selects
its company. Existing local accounts must match the supplied password; passwords are never
changed or printed. Login uses the normal 2FA enrollment flow. Success prints company id and
entity counts. A repeat without flags makes no document writes; `--reset` refreshes dates and
replaces only this owner's demo-company Strategy children, retaining the company id and user.
An interrupted/incomplete seed exits nonzero until reseeded with `--reset`. No head tokens are
issued. Source snippets reconstruct the case; seeding does not fetch or reverify websites.

Counts above the initial seed counts are normal demo use; a repeat preserves them and reports
`seeded:false`. Post-deploy uses `--if-missing`, leaving any existing demo untouched, and continues
smoke checks if seeding fails. Refresh dates with `--reset` before a showcase; Today deadlines and
draft rounds otherwise age with the original seed day. Use a second empty account to demo onboarding.
When reinstalling `nginx-ceo.conf`, preserve the live certbot TLS configuration or rerun certbot
before serving traffic; the checked-in port-80 template does not contain the live TLS additions.
