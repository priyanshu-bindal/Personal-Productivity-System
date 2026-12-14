import { Bell, Clock3, ShieldCheck, TriangleAlert, UserRound } from 'lucide-react'
import { motion, useReducedMotion } from 'framer-motion'
import { cn } from '@/lib/utils'

const sections = [
  { id: 'account', label: 'Account', short: 'Account', icon: UserRound },
  { id: 'practice', label: 'Practice', short: 'Practice', icon: Clock3 },
  { id: 'notifications', label: 'Notifications', short: 'Alerts', icon: Bell },
  { id: 'data', label: 'Data & privacy', short: 'Data', icon: ShieldCheck },
  { id: 'danger', label: 'Danger zone', short: 'Danger', icon: TriangleAlert },
] as const

export type SettingsSection = typeof sections[number]['id']

export function SettingsTabs({ active, onSelect }: {
  active: SettingsSection
  onSelect: (id: SettingsSection) => void
}) {
  const reduced = useReducedMotion()
  return (
    <div role="tablist" aria-label="Settings" className="flex border-b border-white/10 @min-[42rem]:gap-6 @min-[55rem]:gap-9">
      {sections.map(({ id, label, short, icon: Icon }, index) => {
        const selected = active === id
        const danger = id === 'danger'
        return (
          <button
            type="button"
            key={id}
            role="tab"
            aria-selected={selected}
            aria-label={label}
            id={`settings-${id}`}
            aria-controls={selected ? `panel-${id}` : undefined}
            tabIndex={selected ? 0 : -1}
            onClick={() => onSelect(id)}
            onKeyDown={event => {
              const next = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: sections.length - 1 }[event.key]
              if (next === undefined) return
              event.preventDefault()
              const tab = sections[(next + sections.length) % sections.length]
              document.getElementById(`settings-${tab.id}`)?.focus()
              onSelect(tab.id)
            }}
            className={cn(
              'group relative flex min-w-0 flex-1 cursor-pointer flex-col items-center justify-center gap-1 py-3 text-[11px] font-medium transition-colors focus-visible:outline-blue-400 @min-[42rem]:flex-none @min-[42rem]:flex-row @min-[42rem]:gap-2 @min-[42rem]:px-1 @min-[42rem]:py-4 @min-[42rem]:text-sm',
              selected ? 'text-blue-300' : 'text-zinc-400 hover:text-zinc-100',
              danger && 'ml-auto hover:text-rose-300',
              danger && selected && 'text-rose-300'
            )}
          >
            <Icon aria-hidden strokeWidth={1.8} className="size-[17px] transition-transform motion-safe:group-hover:-translate-y-0.5" />
            <span className="hidden @min-[42rem]:inline">{label}</span>
            <span className="@min-[42rem]:hidden">{short}</span>
            {selected && (
              <motion.span
                layoutId="settings-indicator"
                aria-hidden
                transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 480, damping: 38 }}
                className={cn('absolute inset-x-0 -bottom-px h-0.5 rounded-full',
                  danger ? 'bg-rose-400' : 'bg-blue-400 shadow-[0_0_10px_#60a5fa66]')}
              />
            )}
          </button>
        )
      })}
    </div>
  )
}
