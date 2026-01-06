import { HeroSection } from "@/components/hero-section";
import { ChatInterface } from "@/components/chat-interface";
import { CommunitySection } from "@/components/community-section";

export default function Home() {
  return (
    <div className="min-h-screen bg-[#0B1120]">
      <main className="flex flex-col">
        <HeroSection />
        <ChatInterface />
        <CommunitySection />
      </main>
    </div>
  );
}
