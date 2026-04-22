import { NextIntlClientProvider } from "next-intl";
import { getMessages, setRequestLocale } from "next-intl/server";
import { SessionProvider } from "next-auth/react";
import { AgentConfigProvider } from "@/shared/lib/context/agent-config-context";
import { TopBar } from "@/shared/components/top-bar";
import { PageTitleProvider } from "@/shared/components/page-title";
import { FeedbackFooter } from "@/features/feedback/components/feedback-footer";
import { ConsoleBufferProvider } from "@/features/feedback/lib/console-buffer";
import { routing } from "@/i18n/routing";
import { notFound } from "next/navigation";

type Props = {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
};

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export default async function LocaleLayout({ children, params }: Props) {
  const { locale } = await params;

  if (!routing.locales.includes(locale as 'de' | 'en')) {
    notFound();
  }

  setRequestLocale(locale);

  const messages = await getMessages();

  return (
    <NextIntlClientProvider locale={locale} messages={messages}>
      <SessionProvider>
        <AgentConfigProvider>
          <ConsoleBufferProvider>
            <PageTitleProvider>
              <div className="flex min-h-screen flex-col bg-[#0B1120] pb-10 md:pb-10">
                <TopBar />
                <div className="flex flex-1 flex-col">{children}</div>
                <FeedbackFooter />
              </div>
            </PageTitleProvider>
          </ConsoleBufferProvider>
        </AgentConfigProvider>
      </SessionProvider>
    </NextIntlClientProvider>
  );
}
