# =============================================
# Azure Provisioning Script for RSM Solution Nexus
# Run this once to create all Azure resources
# Prerequisites: az login (Azure CLI authenticated)
# =============================================

param(
    [string]$ResourceGroup = "rg-rsm-solution-nexus",
    [string]$Location = "germanywestcentral",
    [string]$SqlServerName = "sql-rsm-nexus",
    [string]$SqlAdminUser = "nexus-admin",
    [string]$AppServicePlan = "plan-rsm-nexus",
    [string]$AppServiceName = "app-rsm-nexus",
    [string]$KeyVaultName = "kv-rsm-nexus"
)

$ErrorActionPreference = "Stop"

Write-Host "========================================" -ForegroundColor Cyan
Write-Host " RSM Solution Nexus - Azure Provisioning" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan

# 1. Resource Group
Write-Host "`n[1/7] Creating Resource Group..." -ForegroundColor Yellow
az group create --name $ResourceGroup --location $Location --output table

# 2. Azure SQL Server
Write-Host "`n[2/7] Creating Azure SQL Server..." -ForegroundColor Yellow
$SqlPassword = Read-Host "Enter SQL Admin Password" -AsSecureString
$BSTR = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($SqlPassword)
$SqlPasswordPlain = [System.Runtime.InteropServices.Marshal]::PtrToStringAuto($BSTR)

az sql server create `
    --name $SqlServerName `
    --resource-group $ResourceGroup `
    --location $Location `
    --admin-user $SqlAdminUser `
    --admin-password $SqlPasswordPlain `
    --output table

# Allow Azure services to access the SQL server
az sql server firewall-rule create `
    --server $SqlServerName `
    --resource-group $ResourceGroup `
    --name "AllowAzureServices" `
    --start-ip-address 0.0.0.0 `
    --end-ip-address 0.0.0.0 `
    --output table

# Allow current client IP
$MyIp = (Invoke-RestMethod -Uri "https://api.ipify.org")
Write-Host "  Adding firewall rule for your IP: $MyIp" -ForegroundColor Gray
az sql server firewall-rule create `
    --server $SqlServerName `
    --resource-group $ResourceGroup `
    --name "ClientIP" `
    --start-ip-address $MyIp `
    --end-ip-address $MyIp `
    --output table

# 3. Production Database
Write-Host "`n[3/7] Creating Production Database (Basic, 5 DTU)..." -ForegroundColor Yellow
az sql db create `
    --server $SqlServerName `
    --resource-group $ResourceGroup `
    --name "nexus-prod" `
    --edition "Basic" `
    --capacity 5 `
    --max-size "2GB" `
    --output table

# 4. Staging Database
Write-Host "`n[4/7] Creating Staging Database (Basic, 5 DTU)..." -ForegroundColor Yellow
az sql db create `
    --server $SqlServerName `
    --resource-group $ResourceGroup `
    --name "nexus-staging" `
    --edition "Basic" `
    --capacity 5 `
    --max-size "2GB" `
    --output table

# 5. App Service Plan + Web App
Write-Host "`n[5/7] Creating App Service (B1 Linux)..." -ForegroundColor Yellow
az appservice plan create `
    --name $AppServicePlan `
    --resource-group $ResourceGroup `
    --location $Location `
    --sku B1 `
    --is-linux `
    --output table

az webapp create `
    --name $AppServiceName `
    --resource-group $ResourceGroup `
    --plan $AppServicePlan `
    --runtime "NODE:20-lts" `
    --output table

# 6. Staging Deployment Slot
Write-Host "`n[6/7] Creating Staging Slot..." -ForegroundColor Yellow
az webapp deployment slot create `
    --name $AppServiceName `
    --resource-group $ResourceGroup `
    --slot staging `
    --output table

# 7. Key Vault
Write-Host "`n[7/7] Creating Key Vault..." -ForegroundColor Yellow
az keyvault create `
    --name $KeyVaultName `
    --resource-group $ResourceGroup `
    --location $Location `
    --sku standard `
    --output table

# Store SQL Password in Key Vault
az keyvault secret set `
    --vault-name $KeyVaultName `
    --name "AZURE-SQL-PASSWORD" `
    --value $SqlPasswordPlain `
    --output table

Write-Host "`n========================================" -ForegroundColor Green
Write-Host " Provisioning Complete!" -ForegroundColor Green
Write-Host "========================================" -ForegroundColor Green
Write-Host ""
Write-Host "SQL Server:  $SqlServerName.database.windows.net" -ForegroundColor White
Write-Host "Prod DB:     nexus-prod" -ForegroundColor White
Write-Host "Staging DB:  nexus-staging" -ForegroundColor White
Write-Host "App Service: $AppServiceName.azurewebsites.net" -ForegroundColor White
Write-Host "Key Vault:   $KeyVaultName" -ForegroundColor White
Write-Host ""
Write-Host "Next Steps:" -ForegroundColor Yellow
Write-Host "  1. Add env vars to .env.local:" -ForegroundColor Gray
Write-Host "     AZURE_SQL_SERVER=$SqlServerName.database.windows.net" -ForegroundColor Gray
Write-Host "     AZURE_SQL_DATABASE=nexus-prod" -ForegroundColor Gray
Write-Host "     AZURE_SQL_USER=$SqlAdminUser" -ForegroundColor Gray
Write-Host "     AZURE_SQL_PASSWORD=<from Key Vault>" -ForegroundColor Gray
Write-Host "  2. Run migrations: npx ts-node lib/db/migrate.ts" -ForegroundColor Gray
Write-Host "  3. Configure App Service env vars in Azure Portal" -ForegroundColor Gray
