"use client";
import { CustomersOverview } from "@/features/knowledge/components/customer/CustomersOverview";
import { usePageTitle } from "@/shared/components/page-title";

export default function SharedHubsPage() {
  usePageTitle("Geteiltes Wissen");
  return (
    <div className="p-6">
      <CustomersOverview scope="shared" />
    </div>
  );
}
