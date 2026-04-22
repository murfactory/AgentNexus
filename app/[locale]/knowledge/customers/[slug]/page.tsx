// app/[locale]/knowledge/customers/[slug]/page.tsx
"use client";
import { CustomerHubDetail } from "@/features/knowledge/components/customer/CustomerHubDetail";

export default function CustomerHubPage() {
  return <CustomerHubDetail scope="customers" />;
}
