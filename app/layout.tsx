import './globals.css'
import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Seminar Coach v3 - AI-Powered Analysis',
  description: 'Analyze financial advisor seminars using AI',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
