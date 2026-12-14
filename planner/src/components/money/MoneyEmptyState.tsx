'use client'

import React from 'react'
import { BarChart3, PieChart, Sparkles, Receipt, Target, TrendingUp, Lightbulb, Wallet } from 'lucide-react'
import { cn } from '@/lib/utils'

const ICON_MAP = {
  BarChart3,
  PieChart,
  Sparkles,
  Receipt,
  Target,
  TrendingUp,
  Lightbulb,
  Wallet,
} as const

export type EmptyStateIconName = keyof typeof ICON_MAP

interface MoneyEmptyStateProps {
  iconName: EmptyStateIconName
  title: string
  description: string
  action?: React.ReactNode
  accentColor?: 'green' | 'blue' | 'amber' | 'emerald'
  className?: string
  minHeight?: string
  showGrid?: boolean
}

export function MoneyEmptyState({
  iconName,
  title,
  description,
  action,
  className,
  minHeight = 'min-h-[200px]',
  showGrid = true,
}: MoneyEmptyStateProps) {
  const Icon = ICON_MAP[iconName] ?? BarChart3

  return (
    <div
      className={cn(
        'relative w-full flex flex-col items-center justify-center text-center p-6 rounded-xl overflow-hidden select-none',
        minHeight,
        className
      )}
    >
      {showGrid && (
        <div
          aria-hidden
          className="absolute inset-0 pointer-events-none opacity-[0.06] bg-[radial-gradient(#ffffff_1px,transparent_1px)] [background-size:18px_18px]"
        />
      )}

      {showGrid && (
        <div
          aria-hidden
          className="absolute inset-x-8 bottom-8 top-8 pointer-events-none opacity-[0.05] border-b border-l border-white"
        />
      )}

      <div className="relative z-10 mb-3">
        <div className="w-10 h-10 rounded-full flex items-center justify-center border border-white/12 bg-white/[0.04] text-zinc-300">
          <Icon className="w-4 h-4 stroke-[1.75]" />
        </div>
      </div>

      <div className="relative z-10 max-w-xs space-y-1 px-2">
        <h4 className="text-xs sm:text-sm font-medium tracking-tight text-zinc-200">
          {title}
        </h4>
        <p className="text-[11px] sm:text-xs text-zinc-500 leading-relaxed max-w-[260px] mx-auto">
          {description}
        </p>
      </div>

      {action && <div className="relative z-10 mt-4">{action}</div>}
    </div>
  )
}
