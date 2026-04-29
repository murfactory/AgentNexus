import { DefaultAzureCredential } from "@azure/identity";

async function run() {
    const token = await new DefaultAzureCredential().getToken("https://management.azure.com/.default");
    const subId = process.env.AZURE_SUBSCRIPTION_ID || "bc720052-7a5c-448a-950f-102ba248df8c";
    const res = await fetch(`https://management.azure.com/subscriptions/${subId}/providers/Microsoft.CostManagement/query?api-version=2023-11-01`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
            type: "ActualCost",
            timeframe: "MonthToDate",
            dataset: {
                granularity: "None",
                aggregation: { totalCost: { name: "Cost", function: "Sum" } },
                grouping: [{ type: "Dimension", name: "ResourceGroupName" }, { type: "Dimension", name: "ServiceName" }]
            }
        })
    });
    console.log(JSON.stringify(await res.json(), null, 2));
}

run().catch(console.error);
