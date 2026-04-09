import { UserBadge } from "@/shared/components/user-badge";
import { LandingPage } from "@/features/landing/components/landing-page";

export default function Home() {
  return (
    <>
      <UserBadge />
      <LandingPage />
    </>
  );
}
