'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { LayoutGroup, motion, useReducedMotion } from 'framer-motion'
import {
  BookOpen, CalendarDays, ChartNoAxesCombined, LayoutDashboard, LogOut, Megaphone,
  MessageSquare, NotebookPen, PanelLeftClose, PanelLeftOpen, Settings, Wallet,
  type LucideIcon,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { signout } from '@/app/auth/actions'
import { GlobalSearch } from '@/components/GlobalSearch'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

const groups = [
  {
    name: 'Workspace',
    links: [
      { name: 'Today', href: '/', icon: LayoutDashboard },
      { name: 'Messages', href: '/messages', icon: MessageSquare },
      { name: 'Calendar', href: '/calendar', icon: CalendarDays },
      { name: 'Notes', href: '/notes', icon: NotebookPen },
    ],
  },
  {
    name: 'Personal',
    links: [
      { name: 'My Skills', href: '/skills', icon: BookOpen },
      { name: 'Progress', href: '/progress', icon: ChartNoAxesCombined },
      { name: 'Money', href: '/money', icon: Wallet },
    ],
  },
  {
    name: 'Admin',
    links: [{ name: 'Announcements', href: '/admin/announcements', icon: Megaphone }],
  },
]

const row = 'group/row relative flex h-11 w-full shrink-0 items-center gap-3 rounded-xl px-3 text-[14px] font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-blue-400 [@media(max-height:740px)]:h-10'
const label = 'relative truncate transition-opacity duration-150 group-data-[collapsed=true]/sidebar:opacity-0 motion-reduce:transition-none'

function SidebarLink({ name, href, icon: Icon, collapsed }: {
  name: string
  href: string
  icon: LucideIcon
  collapsed: boolean
}) {
  const pathname = usePathname()
  const [preload, setPreload] = useState(false)
  const active = pathname === href || (href !== '/' && pathname.startsWith(href + '/'))
  const reduced = useReducedMotion()
  return (
    <Tooltip disabled={!collapsed}>
      <TooltipTrigger
        render={
          <Link
            href={href}
            prefetch={preload && !active ? true : null}
            onMouseEnter={() => setPreload(true)}
            onMouseLeave={() => setPreload(false)}
            onFocus={() => setPreload(true)}
            onBlur={() => setPreload(false)}
            aria-label={name}
            aria-current={active ? 'page' : undefined}
            className={cn(row, active
              ? 'text-white'
              : 'text-zinc-400 hover:bg-white/[0.045] hover:text-zinc-100')}
          />
        }
      >
        {active && (
          <motion.span
            aria-hidden
            layoutId="selected"
            initial={false}
            transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 480, damping: 39 }}
            className="absolute inset-0 border border-blue-400/20 bg-linear-to-r from-blue-500/[0.18] to-blue-400/[0.06] shadow-[inset_0_1px_0_#ffffff06]"
            style={{ borderRadius: 12 }}
          >
            <span className="absolute inset-y-0 -left-px my-auto h-4 w-0.5 rounded-full bg-blue-400 shadow-[0_0_10px_#60a5fa99]" />
          </motion.span>
        )}
        <Icon
          aria-hidden
          strokeWidth={1.75}
          className={cn('relative size-5 shrink-0 transition-transform duration-200 motion-safe:group-hover/row:scale-110',
            active && 'text-blue-300', href === '/settings' && 'motion-safe:group-hover/row:rotate-45')}
        />
        <span className={label}>{name}</span>
      </TooltipTrigger>
      <TooltipContent side="right" sideOffset={12}>{name}</TooltipContent>
    </Tooltip>
  )
}

export function Sidebar() {
  const [collapsed, setCollapsed] = useState(false)
  const [isAdmin, setIsAdmin] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    async function checkAdmin() {
      try {
        const res = await fetch('/api/auth/me', { signal: controller.signal })
        if (res.ok) {
          const data = await res.json()
          if (!controller.signal.aborted) setIsAdmin(data.isAdmin === true)
        }
      } catch {
        // Keep restricted links hidden when the session cannot be verified.
      }
    }
    void checkAdmin()
    return () => controller.abort()
  }, [])

  const toggleLabel = collapsed ? 'Expand sidebar' : 'Collapse sidebar'
  return (
    <aside
      aria-label="FocusFlow sidebar"
      data-collapsed={collapsed}
      className={cn(
        'peer/sidebar group/sidebar fixed inset-y-0 left-0 z-30 hidden h-dvh flex-col border-r border-white/[0.075] bg-[#101012] bg-[radial-gradient(ellipse_at_0%_0%,#19223777,transparent_40%)] motion-safe:transition-[width] motion-safe:duration-200 md:flex',
        collapsed ? 'w-[77px]' : 'w-64'
      )}
    >
      <div className="shrink-0 px-4 pt-5 pb-3 [@media(max-height:740px)]:pt-3">
        <div className="relative mb-5 flex h-10 items-center justify-between gap-1 [@media(max-height:740px)]:mb-3">
          <Link
            href="/"
            aria-label="FocusFlow home"
            className={cn(
              'group/brand flex min-w-0 items-center gap-2.5 overflow-hidden rounded-lg focus-visible:outline-blue-400',
              collapsed ? 'mx-auto' : 'pl-1'
            )}
          >
            <svg aria-hidden viewBox="0 0 36 36" className="size-8 shrink-0 drop-shadow-[0_3px_9px_#387fff33]">
              <defs>
                <linearGradient id="focusflow-mark" x1="0" y1="0" x2="1" y2="1">
                  <stop stopColor="#75baff" />
                  <stop offset="1" stopColor="#315bee" />
                </linearGradient>
              </defs>
              <rect x=".5" y=".5" width="35" height="35" rx="11" fill="url(#focusflow-mark)" stroke="#ffffff55" />
              <path d="M9 9h19l-4 5H9zM9 17h14l-4 5H9z" fill="white" />
              <path d="M9 25h9l-4 5H9z" fill="#c2e2ff" className="transition-transform motion-safe:group-hover/brand:translate-x-0.5" />
            </svg>
            {!collapsed && <span className="text-[19px] font-semibold tracking-[-0.045em] text-white">FocusFlow</span>}
          </Link>
          <button type="button" aria-label={toggleLabel} title={toggleLabel} aria-expanded={!collapsed}
            onClick={() => setCollapsed(value => !value)}
            className={cn(
              'grid shrink-0 cursor-pointer place-items-center text-zinc-400 transition-colors hover:text-white focus-visible:outline-blue-400',
              collapsed
                ? 'absolute -right-4 size-6 translate-x-1/2 rounded-full border border-white/15 bg-zinc-900 shadow-sm hover:bg-zinc-800'
                : 'size-8 rounded-lg hover:bg-white/[0.07]'
            )}>
            {collapsed ? <PanelLeftOpen className="size-3.5" /> : <PanelLeftClose className="size-[18px]" />}
          </button>
        </div>
        <GlobalSearch />
      </div>

      <LayoutGroup id="desktop-sidebar">
        <nav aria-label="Main navigation" className="min-h-0 flex-1 space-y-6 overflow-y-auto px-4 pt-3 pb-4 [scrollbar-width:none] [@media(max-height:740px)]:space-y-3">
          {groups.map(group => {
            if (group.name === 'Admin' && !isAdmin) return null
            return (
              <section key={group.name} aria-label={group.name}>
                <div aria-hidden className="mb-2 flex h-4 items-center px-3">
                  {collapsed ? <span className="h-px w-full bg-white/10" /> :
                    <span className="truncate text-[10px] font-semibold tracking-[0.15em] text-zinc-500 uppercase">{group.name}</span>}
                </div>
                <div className="space-y-1">
                  {group.links.map(item => <SidebarLink key={item.href} {...item} collapsed={collapsed} />)}
                </div>
              </section>
            )
          })}
        </nav>
        <footer className="mx-4 shrink-0 space-y-1 border-t border-white/[0.08] py-4 [@media(max-height:740px)]:py-2">
          <SidebarLink name="Settings" href="/settings" icon={Settings} collapsed={collapsed} />
          <form action={signout}>
            <button type="submit" aria-label="Log out" title={collapsed ? 'Log out' : undefined}
              className={cn(row,'cursor-pointer text-zinc-400 hover:bg-rose-400/[0.07] hover:text-rose-300')}>
              <LogOut aria-hidden className="size-5 shrink-0 transition-transform motion-safe:group-hover/row:translate-x-0.5" strokeWidth={1.75}/>
              <span className={label}>Log out</span>
            </button>
          </form>
        </footer>
      </LayoutGroup>
    </aside>
  )
}
