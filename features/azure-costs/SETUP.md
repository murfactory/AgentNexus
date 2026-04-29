# Azure Costs Tile — Setup

Admin-only tile showing month-to-date Azure spend, monthly trend, services and resource groups.

## Required environment variable

Add to **App Service Configuration** (prod + staging) and **`.env.local`** (dev):

```
AZURE_SUBSCRIPTION_ID=bc720052-7a5c-448a-950f-102ba248df8c
```

## Required role assignment

The identity that the app uses to call Azure Cost Management needs the role
`Cost Management Reader` on the subscription.

### App Service (prod / staging) — Managed Identity

1. Enable **System-assigned Managed Identity** on the App Service if not already on:
   ```bash
   az webapp identity assign \
     --name rsm-nxs-prd-8r2 \
     --resource-group rsm-solution-nexus
   ```

2. Note the printed `principalId`, then assign the role:
   ```bash
   APP_PRINCIPAL_ID=<principalId from step 1>
   SUB_ID=bc720052-7a5c-448a-950f-102ba248df8c

   az role assignment create \
     --assignee $APP_PRINCIPAL_ID \
     --role "Cost Management Reader" \
     --scope /subscriptions/$SUB_ID
   ```

3. Repeat for staging (`rsm-nxs-stg-4q7`).

### Local development

`DefaultAzureCredential` falls back to the `az` CLI. Just ensure:

```bash
az login
az account set --subscription bc720052-7a5c-448a-950f-102ba248df8c
```

No additional role needed if your user already has Contributor or higher on the
subscription (which includes Cost Management Reader).

## Database migration

Run [shared/lib/db/migrations/037_azure_cost_snapshots.sql](../../shared/lib/db/migrations/037_azure_cost_snapshots.sql)
on `nexus-prod` (and `nexus-staging` if used). Creates the `AzureCostSnapshots`
cache table. Idempotent.

## How it works

- **Cache TTL**: 1 hour. First page load after the TTL expires triggers a fresh
  fetch from the Cost Management API.
- **Manual refresh**: Button in the UI does `POST /api/azure-costs` and bypasses
  the cache.
- **Failure handling**: If the Azure API is down but the cache has data, the UI
  serves the cached snapshot and shows a "Cache" badge.
- **Access**: Admin-only at both API (`requireAdmin`) and UI (client-side guard)
  level.

## Files

- [features/azure-costs/lib/azure-cost-api.ts](lib/azure-cost-api.ts) — Cost Management REST client
- [features/azure-costs/lib/cost-cache.ts](lib/cost-cache.ts) — DB cache + freshness logic
- [app/api/azure-costs/route.ts](../../app/api/azure-costs/route.ts) — admin-only GET + POST
- [app/[locale]/azure-costs/page.tsx](../../app/[locale]/azure-costs/page.tsx) — page entry
