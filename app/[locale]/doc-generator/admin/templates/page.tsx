import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { DocGeneratorAdmin } from "@/features/doc-generator/components/admin/doc-generator-admin";

export const metadata: Metadata = {
    title: "Doc Generator – Vorlagen",
};

export default async function DocGeneratorAdminPage() {
    const session = await auth();
    if (!session?.user?.email) {
        redirect("/api/auth/signin");
    }
    const user = await getUserByEmail(session.user.email);
    if (!user || user.role !== "admin") {
        redirect("/doc-generator");
    }
    return <DocGeneratorAdmin />;
}
