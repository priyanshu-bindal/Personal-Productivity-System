import type { ReactNode } from 'react'
import { Geist, Geist_Mono, Space_Grotesk } from 'next/font/google'
import './money.css'

const geistSans = Geist({
  subsets: ['latin'],
  variable: '--font-money-sans',
  display: 'swap',
})

const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-money-display',
  display: 'swap',
})

const geistMono = Geist_Mono({
  subsets: ['latin'],
  variable: '--font-money-mono',
  display: 'swap',
})

export default function MoneyLayout({ children }: { children: ReactNode }) {
  return (
    <div
      className={`${geistSans.variable} ${spaceGrotesk.variable} ${geistMono.variable} money-shell min-h-screen w-full min-w-0`}
    >
      {children}
    </div>
  )
}
