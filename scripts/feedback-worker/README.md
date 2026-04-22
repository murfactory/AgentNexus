# Feedback Auto-Fix Worker

Runs alongside `dev-board-worker.service` on the same Azure VM. Polls GHE issues
in `RSM-Digital-Solutions/RSM-Solution-Nexus` with label `user-feedback` and
auto-fixes them via Claude Code CLI — or escalates to admin.

Spec: [docs/superpowers/specs/2026-04-22-feedback-auto-fix-runner-design.md](../../docs/superpowers/specs/2026-04-22-feedback-auto-fix-runner-design.md)

## Setup on the VM (one-time, alongside existing dev-board-worker)

Assumes the VM already has Node 20, `gh` CLI and `@anthropic-ai/claude-code`
installed from the dev-board-worker setup.

### 1. Clone the target repo (or reuse existing clone path)

```bash
sudo mkdir -p /home/azureuser/repos
cd /home/azureuser/repos
# if not already cloned:
git clone https://rsm-es-microsoft.ghe.com/RSM-Digital-Solutions/RSM-Solution-Nexus.git
cd RSM-Solution-Nexus
gh auth setup-git
```

The worker will run `git reset --hard` + `git clean -fd` + `git checkout main` at
the start of every run. Do **not** use this clone for manual work.

### 2. Install worker code

```bash
sudo mkdir -p /opt/feedback-worker
sudo chown azureuser:azureuser /opt/feedback-worker
git clone https://rsm-es-microsoft.ghe.com/RSM-Digital-Solutions/RSM-Solution-Nexus.git /tmp/nexus-update
cp -r /tmp/nexus-update/Nexus-App/scripts/feedback-worker/* /opt/feedback-worker/
```

### 3. Env-File

```bash
sudo cp /opt/feedback-worker/.env.example /etc/feedback-worker.env
sudo chmod 600 /etc/feedback-worker.env
sudo nano /etc/feedback-worker.env
# Fill in FEEDBACK_WORKER_API_KEY (generate random), reuse GH_TOKEN + ANTHROPIC_AUTH_TOKEN from dev-board-worker
```

Set the same `FEEDBACK_WORKER_API_KEY` as a Web-App-Setting on both Staging and
Prod App Services:

```bash
az webapp config appsettings set -n rsm-nxs-prd-8r2 -g rsm-solution-nexus \
  --settings FEEDBACK_WORKER_API_KEY=<same-random-string>
az webapp config appsettings set -n rsm-nxs-stg-4q7 -g rsm-solution-nexus \
  --settings FEEDBACK_WORKER_API_KEY=<same-random-string>
```

### 4. systemd

```bash
sudo cp /opt/feedback-worker/feedback-worker.service.template /etc/systemd/system/feedback-worker.service
sudo systemctl daemon-reload
sudo systemctl enable feedback-worker
sudo systemctl start feedback-worker
sudo systemctl status feedback-worker
```

### 5. Logs

```bash
sudo journalctl -u feedback-worker -f
tail -f /var/log/feedback-worker.log
```

## Kill Switch

Set `FEEDBACK_WORKER_ENABLED=false` in `/etc/feedback-worker.env` and restart
the service. The worker will keep polling (heartbeats + "paused" status) but
never claim an issue.

```bash
sudo sed -i 's/^FEEDBACK_WORKER_ENABLED=.*/FEEDBACK_WORKER_ENABLED=false/' /etc/feedback-worker.env
sudo systemctl restart feedback-worker
```

## Updates

```bash
cd /tmp/nexus-update && git pull
sudo cp /tmp/nexus-update/Nexus-App/scripts/feedback-worker/worker.mjs /opt/feedback-worker/
sudo cp -r /tmp/nexus-update/Nexus-App/scripts/feedback-worker/lib /opt/feedback-worker/
sudo systemctl restart feedback-worker
```

## Smoke-Test

1. Feedback-Widget auf Prod öffnen, simplen Bug melden (e.g. "Typo in german dashboard subtitle — should read 'Kundenservice' instead of 'Kundenservise'").
2. Within ~2 min the issue should show label `auto-fix-running`.
3. Within ~10 min the issue should have label `auto-fix-done` with a comment linking the PR and deploy run.
4. If escalated: label `needs-human` plus a comment with the plan.
