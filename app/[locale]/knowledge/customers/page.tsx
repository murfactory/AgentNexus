// app/[locale]/knowledge/customers/page.tsx
"use client";
import { CustomersOverview } from "@/features/knowledge/components/customer/CustomersOverview";
import { usePageTitle } from "@/shared/components/page-title";

export default function CustomersOverviewPage() {
  usePageTitle("Kunden");
  return (
    <div className="p-6">
      <CustomersOverview />
    </div>
  );
}
