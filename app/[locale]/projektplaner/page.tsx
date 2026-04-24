import { redirect } from "next/navigation";

export default async function ProjektplanerRootPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  redirect(`/${locale}/projektplaner/projekte`);
}
