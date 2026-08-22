# VPS 24/7 deployment runbook

Status: production handoff contract
Last updated: 2026-08-22

## What 24/7 means

PM2 can keep one compiled bot process running and restore it after a process crash or VPS
reboot. WhatsApp's multi-device architecture lets a linked companion connect independently,
so the primary mobile does not need a continuous connection after pairing.

This does **not** mean the service works without all connectivity:

- the VPS must remain powered on and have outbound internet access;
- WhatsApp, DNS, OpenAI, and xAI must be reachable from the VPS for all AI features;
- the phone account must remain registered and the linked session must remain valid;
- a WhatsApp logout, account restriction, or protocol change can still require repair;
- natural conversation needs the OpenAI API; deterministic stock commands need only the
  VPS, WhatsApp connection, and local SQLite state.

Baileys is an unofficial WhatsApp Web client. PM2 improves process availability; it cannot
make an unofficial integration equivalent to Meta's supported Business API.

## Required inputs

Do not send these in a public issue, commit, screenshot, or chat log:

1. VPS public IP or hostname.
2. A sudo-capable SSH username and SSH key (password login is not preferred).
3. Ubuntu 24.04 LTS or another supported Linux distribution.
4. The bot and owner phone numbers for the VPS `.env`.
5. Dedicated OpenAI and xAI API keys with project budgets/rate limits.
6. FFmpeg installed for incoming video analysis.
7. Phone access to scan one fresh Linked Devices QR.

Recommended minimum for this multimodal single-owner MVP: 1 vCPU, 2 GB RAM, 10 GB persistent disk,
and a provider with reliable outbound HTTPS/WebSocket connectivity. SQLite and WhatsApp
auth must live on persistent storage, not an ephemeral filesystem.

## 1. Prepare the host

Install OS security updates, Git, CA certificates, FFmpeg, and a compiler toolchain. Install a
currently supported LTS release of Node.js; Node.js 24 LTS is the production recommendation
for this runbook. Verify before continuing:

```bash
node --version
npm --version
git --version
ffmpeg -version
```

`node --version` must show v22 or newer. Do not use Node 20: it is end-of-life as of this
runbook date.

Create a dedicated unprivileged account and persistent directories:

```bash
sudo useradd --create-home --shell /bin/bash stockbot
sudo install -d -o stockbot -g stockbot -m 750 /opt/psx-signalbot
sudo install -d -o stockbot -g stockbot -m 700 /var/lib/psx-signalbot
```

Install PM2 using the same Node.js installation that the `stockbot` service will use:

```bash
sudo npm install --global pm2
pm2 --version
```

If Node.js is managed per-user, install and run PM2 as `stockbot`, then use the exact
startup command PM2 prints later. Mixing root's Node.js/PM2 with the service user's Node.js
is a common reboot failure.

## 2. Clone the reviewed branch

```bash
sudo -u stockbot git clone --branch feat/baileys-openai-stockbot --single-branch \
  https://github.com/zakshub/stockbot.git /opt/psx-signalbot
cd /opt/psx-signalbot
sudo -u stockbot npm ci
sudo -u stockbot npm run check
```

`npm ci` must show `libsignal@6.0.0` patched successfully. Stop if the install-time patch
fails; running without it can expose Signal session objects in PM2 logs.

## 3. Configure secrets

```bash
sudo -u stockbot cp .env.example .env
sudo chmod 600 .env
sudo -u stockbot nano .env
```

Set at least:

```dotenv
NODE_ENV=production
DB_PATH=/var/lib/psx-signalbot/psx-signalbot.sqlite
APP_TIME_ZONE=Asia/Karachi
HOST=127.0.0.1
PORT=3000
WHATSAPP_BOT_NUMBER=<bot-number-in-international-digits>
WHATSAPP_ALLOWED_NUMBERS=<owner-number-in-international-digits>
WHATSAPP_AUTH_DIR=/var/lib/psx-signalbot/whatsapp-auth
FURQAN_OPENAI_API_KEY=<dedicated-project-key>
FURQAN_XAI_API_KEY=<dedicated-xai-key>
```

Keep exactly one owner number unless a later explicit security change approves another.
Do not include `+`, spaces, dashes, or local leading zeroes in international digits.

The PM2 file deliberately sets only `NODE_ENV`; `.env` remains authoritative for paths,
identity, model, and limits.

Validate without printing secrets:

```bash
sudo -u stockbot npm run config:check
sudo -u stockbot npm run db:init
```

## 4. Rotate and pair WhatsApp on the VPS

Do not copy the currently exposed local auth session to production. On the phone, open
**WhatsApp > Linked devices**, identify the old stockbot companion, and log it out. Keep the
phone account itself registered.

Pair a fresh VPS session:

```bash
sudo -iu stockbot
cd /opt/psx-signalbot
npm run whatsapp:pair
```

On the bot phone:

1. Open **Linked devices**.
2. Choose **Link a device**.
3. Scan the QR visible in the SSH terminal.
4. Wait for `Furqan WhatsApp connection opened for the configured bot account.`
5. Press `Ctrl+C` once after the connection is stable; PM2 will start production next.

Never paste or archive the QR, auth directory, Signal session output, or `.env` in Git.

## 5. Start one PM2 process

Still logged in as `stockbot`:

```bash
cd /opt/psx-signalbot
pm2 start ecosystem.config.cjs
pm2 status
pm2 logs psx-signalbot --lines 100
curl --fail http://127.0.0.1:3000/health
```

There must be exactly one `psx-signalbot` instance. Do not use cluster mode and do not run
`npm run dev`, `npm run whatsapp:pair`, or another PM2 instance at the same time.

## 6. Restore after reboot

As `stockbot`, run:

```bash
pm2 startup
```

PM2 prints one privileged command containing the correct service user, home, and Node.js
path. Exit to the sudo-capable administrator and run that exact displayed command. Then:

```bash
sudo -iu stockbot pm2 save
sudo systemctl status pm2-stockbot
```

Perform one controlled reboot test:

```bash
sudo reboot
```

After SSH reconnects:

```bash
sudo -iu stockbot pm2 status
curl --fail http://127.0.0.1:3000/health
sudo -iu stockbot pm2 logs psx-signalbot --lines 100
```

Repeat PM2 startup registration after changing the Node.js installation path.

## 7. Network hardening

Baileys and OpenAI use outbound connections. No public inbound port is required for bot
messages. Keep port 3000 bound to `127.0.0.1` and do not expose it in the provider firewall.

Allow SSH from a trusted source where practical. Before enabling or changing UFW, confirm
the real SSH port and create the matching allow rule; a blind `ufw enable` can lock you out.
The minimum policy is:

- inbound: SSH only;
- outbound: DNS and HTTPS/WebSocket access;
- port 3000: loopback only.

## 8. End-to-end acceptance test

From the owner number only:

```text
salam
init stock
portfolio
EFERT ki position risk simple batao
deactivate stock
```

Expected:

1. `salam` gets a natural Furqan response when the API key is valid.
2. Activation confirms strict stock-guru mode.
3. `portfolio` returns the seven locally stored holdings.
4. The free-form question stays inside PSX, labels local/missing data, and uses no guarantee.
5. Deactivation returns to normal mode and clears the prior mode history.
6. A short voice note receives a text response based on transcription.
7. A JPEG/PNG screenshot with a caption receives a visual explanation.
8. `pic banao rainy Karachi at night` returns one image.
9. A short MP4 receives a response labeled as sampled-frame/audio analysis.
10. Public direct text receives restricted Furqan/OpenAI only when enabled. Public media is
    not downloaded; groups, statuses, bot-sent messages, and unresolved senders receive no reply.

Then switch the primary phone to airplane mode for a short controlled test. The linked VPS
session should continue because companion devices connect independently. Turn the phone back
on afterward; do not treat long-term phone inactivity or account logout as supported uptime.

## 9. Safe update procedure

Do not use zero-downtime reload for this app: overlapping old/new processes can open two
Baileys sockets against the same auth state. Use one hard restart:

```bash
sudo -iu stockbot
cd /opt/psx-signalbot
git fetch origin
git checkout feat/baileys-openai-stockbot
git pull --ff-only origin feat/baileys-openai-stockbot
npm ci
npm run check
pm2 restart ecosystem.config.cjs --update-env
pm2 save
curl --fail http://127.0.0.1:3000/health
```

Back up before a migration-bearing release.

## 10. Backup and incident response

At minimum, protect:

- `/var/lib/psx-signalbot/psx-signalbot.sqlite`;
- `/var/lib/psx-signalbot/whatsapp-auth/`;
- `/opt/psx-signalbot/.env`.

These backups contain financial/conversation data and credentials. Encrypt them and restrict
access. For the simplest consistent backup, briefly stop PM2, copy the files, restart, and
verify health. Test restoration separately.

If a secret appears in logs or a screenshot:

1. Stop the process.
2. Revoke/rotate the OpenAI and/or xAI key if affected.
3. Log out the linked WhatsApp device if auth/Signal material may be affected.
4. Remove only the affected auth directory and pair again.
5. Review PM2 logs and Git history before restart.

## Availability truth

This setup is restart-resilient, not guaranteed 100% available. A single VPS, one SQLite
file, Baileys, WhatsApp, and OpenAI each remain a dependency or single point of failure.
For this private MVP, one hardened VPS and tested backups are the simplest correct design.
