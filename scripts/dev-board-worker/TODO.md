# Dev Board Worker — Offene Punkte

Stand: 2026-04-17 (Session 1 abgeschlossen: VM produktiv, Worker pollt Staging)

## 🔴 Blocker für End-to-End Test

- [ ] **Anthropic API License + Token** — aktuell keine Lizenz; `ANTHROPIC_AUTH_TOKEN` ist Platzhalter. Ohne → Worker pickt Tickets aber `claude -p` scheitert.
  - Bezugsweg: <https://console.anthropic.com> → Org anlegen/beitreten → API Key erstellen (`sk-ant-api03-...`)
  - Budget-Alert setzen (z.B. Hard-Limit $100/Monat)
  - Token sicher auf VM: `ssh dev-board-worker "sudo nano /etc/dev-board-worker.env"`, dann `sudo systemctl restart dev-board-worker`

- [ ] **GitHub Token** — blockt auf Org-Entscheidung
  - Option A: Dein User-PAT (fine-grained sobald Org-Admin aktiviert, sonst classic mit `repo`) — pragmatisch für Test
  - Option B: Machine User `rsm-devboard-bot` — braucht Email-Alias + GHE-Seat + Org-Member-Status
  - Option C: GitHub App (worker.mjs-Änderung für Installation-Token-Refresh nötig)
  - Org-Admin-Aktion: `Settings → Third-party Access → Personal access tokens → Allow access via fine-grained PATs` aktivieren

## 🟡 Security Hardening (aus Kosten-&-Sicherheit-Doku + Session 1)

- [ ] **Azure SQL via Managed Identity** statt Username/Password (App Service → DB)
- [ ] **VM-IP automatisch in SQL-Firewall** via ARM/Bicep (wenn Worker irgendwann direkt auf DB zugreift — aktuell nicht der Fall)
- [ ] **Worker-Key Rotation** — aktuell manuell, Schedule: alle 90 Tage. Kalender-Reminder bei 2 Personen.
- [ ] **Secret Scanner in PRs** (Detect Secrets / GitGuardian) auf allen Kunden-Repos aktivieren
- [ ] **Branch Protection** auf `main` in allen Kunden-Repos (Require PR review, dismiss stale approvals, require passing status checks)
- [ ] **2FA Pflicht** für alle Entwickler-Accounts auf rsm-es-microsoft.ghe.com
- [ ] **Azure App Service Managed Identity** — DEVBOARD_WORKER_API_KEY in Key Vault statt App Settings
- [ ] **VM SSH-Zugang** minimieren: nur autorisierte Public Keys, regelmäßig auditieren (`sudo cat /home/azureuser/.ssh/authorized_keys`)
- [ ] **SSH-Port 443 dokumentieren** — ungewöhnliches Setup, muss im Runbook/Handover stehen (Corporate blockt 22)

## 🟢 Nice-to-Have / spätere Phase

- [ ] **Kostentransparenz im Dashboard** (separater Screen laut Doku):
  - VM Uptime + Cost this Month
  - Claude API Calls + Kosten
  - Tickets pro Monat (ROI)
  - Durchschn. Zeit pro Ticket
- [ ] **Migration zu GitHub App** (weg von PAT/Machine User): `@octokit/auth-app`-Plugin in worker.mjs, ~30 Zeilen
- [ ] **Auto-Update Worker Code** — aktuell manuelles scp. Option: git-clone + `git pull` per Cron oder GitHub Webhook
- [ ] **systemd Hardening** weiter ausbauen: `ProtectSystem=strict`, `ReadWritePaths=...`, `RestrictAddressFamilies=...`
- [ ] **Prometheus Metrics / Health-Endpoint** auf Worker für Monitoring
- [ ] **Log-Aggregation** — Worker journald-Logs nach Log Analytics Workspace pipen
- [ ] **AL Language Server** installieren (falls BC-Tests direkt auf VM laufen sollen — siehe README TODO)
- [ ] **Kunden-Repos vorbereiten** in `/home/azureuser/repos/` sobald erste Tickets gestartet werden
- [ ] **VM-Backup-Strategie** — Snapshot vor größeren Worker-Updates, Runbook ergänzen

## 📋 Betriebs-Runbook (Kurzfassung)

### Zugang

```bash
ssh dev-board-worker                            # SSH über Port 443
# Optional in VS Code: Cmd-Palette → "Remote-SSH: Connect to Host" → dev-board-worker
```

### Status & Logs

```bash
ssh dev-board-worker "sudo systemctl status dev-board-worker"
ssh dev-board-worker "sudo journalctl -u dev-board-worker -f"
ssh dev-board-worker "sudo journalctl -u dev-board-worker --since '1 hour ago'"
```

### Worker-Code Update

```bash
scp scripts/dev-board-worker/worker.mjs dev-board-worker:/opt/dev-board-worker/
ssh dev-board-worker "sudo systemctl restart dev-board-worker"
```

### Env / Secrets Update

```bash
ssh dev-board-worker "sudo nano /etc/dev-board-worker.env"
ssh dev-board-worker "sudo systemctl restart dev-board-worker"
```

### Worker-Key Rotation

```bash
# 1. Neuer Key
NEW_KEY=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
# 2. Auf VM setzen
ssh dev-board-worker "sudo sed -i 's|^DEVBOARD_WORKER_API_KEY=.*|DEVBOARD_WORKER_API_KEY=$NEW_KEY|' /etc/dev-board-worker.env"
# 3. Auf Azure App Service setzen (Portal oder Kollege mit az):
#    App Service rsm-nxs-stg-4q7 → Environment variables → DEVBOARD_WORKER_API_KEY → Value neu → Apply
# 4. Worker-Restart
ssh dev-board-worker "sudo systemctl restart dev-board-worker"
# 5. Verify
ssh dev-board-worker "sudo journalctl -u dev-board-worker -n 20 --since '2 minutes ago'"
```

### VM-Kosten-Optimierung

- Auto-Shutdown aktiv: täglich 22:00 Berlin-Zeit (~30% Ersparnis)
- Bei reinem JS/TS-Betrieb ohne AL Language Server: Downgrade auf `Standard_B2s` spart ~70€/Monat

## 🔑 Referenzen

- [scripts/dev-board-worker/README.md](README.md) — ursprüngliche Setup-Doku (Session-0)
- Kosten-&-Sicherheit-Doku (second-brain) — ausführliche Sicherheitsarchitektur
- Azure VM: `dev-board-worker` in RG `rsm-solution-nexus`, Sub `bc720052-7a5c-448a-950f-102ba248df8c`
- Staging: <https://rsm-nxs-stg-4q7.azurewebsites.net>
- Prod: <https://rsm-nxs-prd-8r2.azurewebsites.net>
