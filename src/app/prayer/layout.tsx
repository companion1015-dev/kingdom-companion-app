import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Global Prayer Wall | Kingdom Companion',
  description:
    'Join Christians around the world in prayer. Share prayer requests, encourage others, and celebrate answered prayers on the Kingdom Companion Global Prayer Wall.',
  alternates: {
    canonical: 'https://www.kingdomcomp.com/prayer',
  },
}

export default function PrayerLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return children
}
