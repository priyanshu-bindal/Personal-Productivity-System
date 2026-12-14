'use client'

import * as React from "react"
import { useRouter } from "next/navigation"
import { Calendar, CreditCard, Settings, Search, BookOpen, CheckSquare, StickyNote } from "lucide-react"

import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command"

export function GlobalSearch({ variant = "default" }: { variant?: "default" | "icon" }) {
  const [open, setOpen] = React.useState(false)
  const router = useRouter()
  const trigger = React.useRef<HTMLButtonElement>(null)

  React.useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (!e.defaultPrevented && trigger.current?.getClientRects().length && e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        setOpen((open) => !open)
      }
    }

    document.addEventListener("keydown", down)
    return () => document.removeEventListener("keydown", down)
  }, [])

  const runCommand = React.useCallback((command: () => void) => {
    setOpen(false)
    command()
  }, [])

  return (
    <>
      {variant === "default" ? (
        <button
          ref={trigger}
          type="button"
          aria-label="Search FocusFlow"
          aria-keyshortcuts="Control+k Meta+k"
          title="Search FocusFlow (Ctrl or ⌘ + K)"
          onClick={() => setOpen(true)}
          className="flex h-10 w-full cursor-pointer items-center gap-2.5 overflow-hidden rounded-xl border border-white/[0.09] bg-white/[0.035] px-3 text-[13px] text-zinc-400 shadow-[inset_0_1px_0_#ffffff05] transition-colors hover:border-white/15 hover:bg-white/[0.06] hover:text-zinc-200 focus-visible:outline-blue-400 group-data-[collapsed=true]/sidebar:justify-center group-data-[collapsed=true]/sidebar:px-0"
        >
          <Search className="size-[17px] shrink-0" strokeWidth={1.75} />
          <span className="flex-1 truncate text-left group-data-[collapsed=true]/sidebar:hidden">Search</span>
          <kbd className="inline-flex h-5 shrink-0 items-center rounded-md border border-white/10 bg-white/[0.04] px-1.5 font-mono text-[10px] text-zinc-400 group-data-[collapsed=true]/sidebar:hidden">
            Ctrl K
          </kbd>
        </button>
      ) : (
        <button
          ref={trigger}
          onClick={() => setOpen(true)}
          className="flex flex-col items-center justify-center w-full h-full text-muted-foreground hover:text-foreground transition-colors"
        >
          <Search className="h-5 w-5 mb-1" />
          <span className="text-[10px] font-medium">Search</span>
        </button>
      )}

      <CommandDialog open={open} onOpenChange={setOpen}>
        <CommandInput placeholder="Type a command or search..." />
        <CommandList>
          <CommandEmpty>No results found.</CommandEmpty>
          
          <CommandGroup heading="Navigation">
            <CommandItem onSelect={() => runCommand(() => router.push('/'))}>
              <Calendar className="mr-2 h-4 w-4" />
              <span>Dashboard</span>
            </CommandItem>
            <CommandItem onSelect={() => runCommand(() => router.push('/skills'))}>
              <BookOpen className="mr-2 h-4 w-4" />
              <span>Skills</span>
            </CommandItem>
            <CommandItem onSelect={() => runCommand(() => router.push('/tasks'))}>
              <CheckSquare className="mr-2 h-4 w-4" />
              <span>Tasks</span>
            </CommandItem>
            <CommandItem onSelect={() => runCommand(() => router.push('/notes'))}>
              <StickyNote className="mr-2 h-4 w-4" />
              <span>Notes</span>
            </CommandItem>
            <CommandItem onSelect={() => runCommand(() => router.push('/money'))}>
              <CreditCard className="mr-2 h-4 w-4" />
              <span>Money</span>
            </CommandItem>
          </CommandGroup>
          
          <CommandSeparator />
          
          <CommandGroup heading="Settings">
            <CommandItem onSelect={() => runCommand(() => router.push('/settings'))}>
              <Settings className="mr-2 h-4 w-4" />
              <span>Settings</span>
            </CommandItem>
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </>
  )
}
