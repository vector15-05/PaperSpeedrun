# Deploying PaperSpeedrun on EC2

The whole site (Caddy, the Next.js web app, the API, Postgres, Redis, the four
stage workers and the TTS service) runs with Docker Compose on one EC2
instance. Caddy gets the HTTPS certificate itself. This runbook lists every
manual step, in order. Allow about an hour the first time.

Commands marked **(laptop)** run in the repo on your own machine; **(server)**
runs over SSH on the instance.

## 0. Accounts and limits, before anything costs money

1. **AWS account security.** Turn on MFA for the root user (IAM → Security
   recommendations). Day to day, sign in as an IAM user with MFA, not as root.
2. **Budget alarm.** Billing and Cost Management → Budgets → Create budget →
   *Monthly cost budget*, e.g. $80, with email alerts at 50%, 80% and 100% of
   actual cost and at 100% of forecast cost. Credits don't stop the bill
   counting: the alarm is what warns you.
3. **DuckDNS.** Sign in at <https://www.duckdns.org> and create a subdomain,
   e.g. `paperspeedrun` → `paperspeedrun.duckdns.org`. You'll point it at the
   server's IP in step 3.
4. **Gemini key for the server.** In Google AI Studio create a separate API
   key just for the server, so you can revoke it without touching your own.
   The site's daily cap (`DAILY_JOB_CAP`, 20 reels) bounds how much it uses.

## 1. Launch the instance

EC2 → Launch instance:

| Setting | Value | Why |
| --- | --- | --- |
| Region | The one closest to you | Latency; prices differ a little by region |
| AMI | Ubuntu Server 24.04 LTS, 64-bit (x86) | What `bootstrap.sh` is written and tested for |
| Instance type | `m7i-flex.large` (2 vCPU, 8 GiB) | Free-tier eligible. One job peaks at about 2.3 GB and two overlapping jobs at about 3.7 GB, so both fit in memory. `c7i-flex.large` (4 GiB) is cheaper but leans on swap when jobs overlap |
| Key pair | Create one (ED25519, `.pem`), save it as `~/.ssh/paperspeedrun.pem`, then `chmod 400` it | SSH access |
| Security group | SSH (22) from **My IP**; HTTP (80) and HTTPS (443) from anywhere; optionally Custom UDP 443 from anywhere (HTTP/3) | Only Caddy is public. Postgres, Redis and the API listen on the instance's loopback only |
| Storage | 30 GiB gp3 | Images (~3 GB), build cache, reels, gameplay |

## 2. Give it a fixed address

EC2 → Elastic IPs → Allocate → select it → Associate → your instance. The
address now survives stops and starts. Note it below as `<ip>`.

## 3. Point the hostname at it

On duckdns.org, type `<ip>` into your subdomain's *current ip* field and press
*update ip*. Check from your laptop (wait a minute if it's empty):

```bash
dig +short paperspeedrun.duckdns.org     # must print <ip>
```

Do this **before** starting the site: Caddy asks Let's Encrypt for a
certificate on first start, and repeated failures (wrong DNS, closed port 80)
hit Let's Encrypt's rate limits for an hour.

## 4. Prepare the server

**(laptop)**

```bash
scp -i ~/.ssh/paperspeedrun.pem deploy/bootstrap.sh ubuntu@<ip>:
ssh -i ~/.ssh/paperspeedrun.pem ubuntu@<ip> bash bootstrap.sh
```

It installs Docker and Compose, caps container logs, adds a 4 GB swap file and
creates a deploy key. It prints the key's public half at the end: add it on
GitHub under the repo's **Settings → Deploy keys → Add deploy key**, title
`ec2`, **without** write access. The server can then read this one repo and
nothing else.

## 5. Get the code and configure it

**(server)** Log in again (so the `docker` group applies):

```bash
ssh -i ~/.ssh/paperspeedrun.pem ubuntu@<ip>
git clone -b main git@github.com:vector15-05/PaperSpeedrun.git
```

On the first connection SSH shows github.com's key fingerprint: compare it with
[GitHub's published fingerprints](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/githubs-ssh-key-fingerprints)
before typing `yes`.

```bash
cd PaperSpeedrun
bash deploy/init-env.sh paperspeedrun.duckdns.org
nano .env        # paste the server's key after GEMINI_API_KEY=
```

`init-env.sh` writes `.env` (readable only by you) with the hostname, a random
Postgres password and a random IP-hash salt. Don't run it twice: Postgres keeps
the password it was first started with.

## 6. Upload the gameplay and the finished reels

The gameplay clip and reels aren't in git. **(laptop)**

```bash
RSYNC_RSH="ssh -i ~/.ssh/paperspeedrun.pem" deploy/sync-assets.sh ubuntu@<ip>
```

This sends `assets/gameplay/` (about 485 MB) and, for the Transformer, DPO, KAN
and ResNet reels, only the files the site needs (about 130 MB). Name arXiv IDs
after the host to send others.

## 7. Start the site

**(server)**

```bash
cd ~/PaperSpeedrun
docker compose up -d --build          # first build: about 10-15 min
docker compose logs -f caddy tts      # watch the certificate and the TTS model download
```

When `caddy` logs `certificate obtained successfully` and `tts` reports
healthy, add the reels to the database:

```bash
docker compose run --rm worker seed-reel 1706.03762 2305.18290 2404.19756 1512.03385
```

## 8. Check it works

- `https://paperspeedrun.duckdns.org` loads with a padlock and shows the
  gallery (Transformer, DPO and KAN; ResNet is unlisted by license).
- `http://paperspeedrun.duckdns.org` redirects to `https://`.
- `curl https://paperspeedrun.duckdns.org/api/readyz` prints `{"ok":true}`.
- Submit a paper that has no reel yet and watch its job page reach *done*
  (2 to 10 minutes). Then `free -h` to see memory after a real job.
- Two different networks (say, your laptop's Wi-Fi and your phone's mobile
  data) each get their own hourly allowance. If one network's submissions use
  up everyone's, the API isn't seeing real client IPs; see Troubleshooting.

## Day to day

| Task | Command (server, in `~/PaperSpeedrun`) |
| --- | --- |
| Deploy new code | `bash deploy/update.sh` |
| What's running | `docker compose ps` |
| Logs | `docker compose logs -f --tail 100 api worker-script` |
| Restart one service | `docker compose restart worker-render` |
| Back up the database | `docker compose exec -T postgres pg_dump -U paperspeedrun paperspeedrun \| gzip > ~/db-$(date +%F).sql.gz` |
| Disk use | `df -h /` and `docker system df` |
| Free space from old images | `docker image prune -f` (`update.sh` does this) |

**Stopping to save money.** Stop the instance from the EC2 console when no one
needs the site; start it again later and Compose restarts everything (all
services use `restart: unless-stopped`). The Elastic IP keeps the address, so
DuckDNS needs no change. A stopped instance still costs a little for its disk
and the reserved IP.

## Security in place

| Layer | What |
| --- | --- |
| Network | Only 22 (your IP), 80 and 443 are open; Postgres, Redis and the API listen on loopback or the Compose network only |
| Caddy | HTTPS with HSTS; `nosniff`, `X-Frame-Options: DENY`, Referrer-Policy, Permissions-Policy, Cross-Origin-Opener-Policy; no `Server` header; no access log |
| Web app | Content Security Policy with a per-request nonce: only the site's own scripts run, and media, fonts and API calls come only from the site |
| API | `helmet` headers; 120 requests per IP per minute on the JSON routes (`REQUESTS_PER_IP_PER_MINUTE`); 3 new reels per IP per hour and 20 per day overall; 4 KB request bodies; IPs stored only as a salted hash; file paths removed from public error messages |
| Containers | Non-root users; `no-new-privileges` everywhere; app containers drop all Linux capabilities (Caddy keeps only the one for binding ports 80 and 443) |
| Secrets | `.env` is readable only by its owner and never committed; the GitHub deploy key is read-only |

## Costs (check the EC2 pricing page for your region)

Roughly, in us-east-1 on demand: `m7i-flex.large` about $0.096/hour (~$70 a
month running all the time), 30 GiB gp3 about $2.40 a month, and the public
IPv4 address about $3.60 a month. About $76 a month running all the time, so
$100 of credits lasts about five weeks; stop the instance when idle to make
them last longer. (`c7i-flex.large` is about $0.085/hour, ~$68 a month in
all.) Gemini usage is bounded by `DAILY_JOB_CAP`.

## Troubleshooting

- **No certificate / browser warning.** `docker compose logs caddy`. Usually
  DNS doesn't point at `<ip>` yet, or ports 80/443 aren't open in the security
  group. Fix it, then `docker compose restart caddy`. If Let's Encrypt
  rate-limited you, wait an hour.
- **Jobs fail at "Writing the script".** `docker compose logs worker-script`.
  503s mean the Gemini model is overloaded (they retry); set
  `GEMINI_MODEL=gemini-3.6-flash` in `.env` and
  `docker compose up -d worker-script`. 429s mean the key's quota is used up.
- **Everything slow, or containers restarting.** `free -h` and
  `docker stats --no-stream`. Two jobs at once fit in 8 GiB; if swap use is
  constant anyway, move to `m7i-flex.xlarge` (16 GiB).
- **Everyone shares one rate limit.** The API should see each visitor's IP
  through Caddy (`TRUST_PROXY=1`). Docker keeps the client's IPv4 address on
  published ports, so this shouldn't happen; if it does, check that no other
  proxy or load balancer sits in front of the instance.
- **The site is down after a reboot.** `sudo systemctl status docker`, then
  `docker compose up -d`.

## Tearing it down

`docker compose down` stops the site (add `-v` to delete the database,
certificates and model volumes too). Then terminate the instance and
**release the Elastic IP**: an unattached Elastic IP keeps costing money.
