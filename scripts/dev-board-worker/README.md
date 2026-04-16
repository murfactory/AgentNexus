# Dev Board Worker

Worker-Prozess der Dev Board Tickets aufnimmt und Claude Code lokal ausführt.
Läuft 24/7 auf einer Azure VM als systemd service.

## Was der Worker tut

1. Alle 30 Sekunden pollt er `GET /api/dev-board/worker/pending`
2. Bei neuen Tickets: atomares `POST /api/dev-board/worker/claim/:id`
3. Führt den kompletten Flow lokal aus:
   - Git fetch, checkout, branch
   - Prompt vom Azure API holen
   - `claude -p <prompt>` ausführen
   - Commit, Push, PR erstellen
4. Meldet Ergebnis via `POST /api/dev-board/worker/callback`

## Azure VM Setup

### 1. VM provisionieren (einmalig)

```bash
# B4ms reicht für BC-Dev (4 vCPU, 16 GB RAM, ~105€/Monat)
# Ubuntu 22.04 LTS
az vm create \
  --resource-group rsm-solution-nexus \
  --name dev-board-worker \
  --image Ubuntu2204 \
  --size Standard_B4ms \
  --admin-username azureuser \
  --ssh-key-values ~/.ssh/id_rsa.pub \
  --location germanywestcentral \
  --tags project=dev-board environment=worker
```

### 2. Auf die VM verbinden

```bash
az vm show -d -g rsm-solution-nexus -n dev-board-worker --query publicIps -o tsv
# ssh azureuser@<public-ip>
```

### 3. Dependencies installieren

```bash
# Node 20
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt-get install -y nodejs git build-essential

# GitHub CLI
curl -fsSL https://cli.github.com/packages/githubcli-archive-keyring.gpg | sudo dd of=/usr/share/keyrings/githubcli-archive-keyring.gpg
echo "deb [arch=$(dpkg --print-architecture) signed-by=/usr/share/keyrings/githubcli-archive-keyring.gpg] https://cli.github.com/packages stable main" | sudo tee /etc/apt/sources.list.d/github-cli.list > /dev/null
sudo apt update && sudo apt install -y gh

# Claude Code CLI
sudo npm install -g @anthropic-ai/claude-code

# AL Language Server (optional — für Tests in BC)
# ...
```

### 4. Worker deployen

```bash
# Repo klonen
sudo mkdir -p /opt/dev-board-worker
sudo chown azureuser:azureuser /opt/dev-board-worker
git clone https://rsm-es-microsoft.ghe.com/RSM-Digital-Solutions/RSM-Solution-Nexus.git /tmp/nexus
cp -r /tmp/nexus/Nexus-App/scripts/dev-board-worker/* /opt/dev-board-worker/
cd /opt/dev-board-worker
npm install  # aktuell keine deps, aber falls später welche
```

### 5. Kunden-Repos vorbereiten

Für jedes Kunden-Repo das automatisiert werden soll:

```bash
cd /home/azureuser/repos
git clone https://rsm-es-microsoft.ghe.com/RSM-DS-GER-Customers/Numab.git
git clone https://rsm-es-microsoft.ghe.com/RSM-DS-GER-Customers/PVA.git
# ...
```

Die Pfade dann im Dev Board Settings als `localPath` eintragen (z.B. `/home/azureuser/repos/Numab`).

### 6. Env-File

```bash
sudo tee /etc/dev-board-worker.env > /dev/null << 'EOF'
DEVBOARD_API_URL=https://rsm-nxs-stg-4q7.azurewebsites.net
DEVBOARD_WORKER_API_KEY=<generiere-random-string>
ANTHROPIC_AUTH_TOKEN=<claude-code-token>
GH_TOKEN=<github-pat>
WORKER_ID=azure-vm-01
POLL_INTERVAL_MS=30000
EOF
sudo chmod 600 /etc/dev-board-worker.env
```

Gleichen Key auch auf Azure App Service setzen:

```bash
az webapp config appsettings set -n rsm-nxs-stg-4q7 -g rsm-solution-nexus \
  --settings DEVBOARD_WORKER_API_KEY=<same-key>
```

### 7. Systemd Service

```bash
sudo tee /etc/systemd/system/dev-board-worker.service > /dev/null << 'EOF'
[Unit]
Description=Dev Board Worker
After=network.target

[Service]
Type=simple
User=azureuser
WorkingDirectory=/opt/dev-board-worker
EnvironmentFile=/etc/dev-board-worker.env
ExecStart=/usr/bin/node /opt/dev-board-worker/worker.mjs
Restart=always
RestartSec=30
StandardOutput=append:/var/log/dev-board-worker.log
StandardError=append:/var/log/dev-board-worker.log

[Install]
WantedBy=multi-user.target
EOF

sudo systemctl daemon-reload
sudo systemctl enable dev-board-worker
sudo systemctl start dev-board-worker
sudo systemctl status dev-board-worker
```

### 8. Logs ansehen

```bash
# Live
sudo journalctl -u dev-board-worker -f

# File
tail -f /var/log/dev-board-worker.log
```

## Updates

Bei Änderungen am `worker.mjs`:

```bash
cd /tmp/nexus && git pull
sudo cp /tmp/nexus/Nexus-App/scripts/dev-board-worker/worker.mjs /opt/dev-board-worker/
sudo systemctl restart dev-board-worker
```

## Troubleshooting

- **"401 Unauthorized"**: Key auf VM und Azure App Service identisch?
- **"Repo-Pfad existiert nicht"**: Kunden-Repo klonen und Pfad in Board Settings setzen
- **`claude: command not found`**: `sudo npm install -g @anthropic-ai/claude-code`
- **Timeout**: `CLAUDE_TIMEOUT_MS` erhöhen in env
