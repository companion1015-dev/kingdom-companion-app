import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Live Prayer",
  description: "Watch live Christian prayer broadcasts on Kingdom Companion. Find spiritual encouragement and join believers in prayer through live streams. You can watch without creating an account.",
};

export default function PrayerLiveLayout({ children }: { children: React.ReactNode }) {
  return children;
}
