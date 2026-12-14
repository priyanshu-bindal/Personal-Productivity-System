import type { ReactNode } from 'react'
import { Geist, Geist_Mono, Space_Grotesk } from 'next/font/google'
import { MoneyNav } from '@/components/money/MoneyNav'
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
      <div className="@container mx-auto flex w-full min-w-0 max-w-6xl flex-col gap-5 p-4 pb-24 sm:p-6 sm:pb-24 md:p-8 md:pb-10 lg:p-10">
        <MoneyNav />
        {children}
      </div>
    </div>
  )
}
