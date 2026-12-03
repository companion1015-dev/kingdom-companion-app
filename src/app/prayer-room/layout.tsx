import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Live Prayer Rooms | Kingdom Companion',
  description:
    'Connect with Christians through live video prayer. Start a prayer room or join others for fellowship, encouragement, and prayer on Kingdom Companion.',
  alternates: {
    canonical: 'https://www.kingdomcomp.com/prayer-room',
  },
}

export default function PrayerRoomLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return children
}
