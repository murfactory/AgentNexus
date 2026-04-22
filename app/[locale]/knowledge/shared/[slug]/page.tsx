// app/[locale]/knowledge/shared/[slug]/page.tsx
"use client";
import { CustomerHubDetail } from "@/features/knowledge/components/customer/CustomerHubDetail";

export default function SharedHubPage() {
  return <CustomerHubDetail scope="shared" />;
}
