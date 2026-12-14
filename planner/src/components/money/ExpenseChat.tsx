'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { MessageCircle, Send, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { createClient } from '@/lib/supabase/client'
import { Input } from '@/components/ui/input'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { expenseChatSuggestions } from '@/lib/expense-insights/chat-stream'
import { summarizeQuestion, type Summary } from '@/lib/expense-insights/intent'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'

type Message = { role: 'user' | 'assistant'; content: string }
const suggestions = Object.keys(expenseChatSuggestions)

export function ExpenseChat() {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const [messages, setMessages] = useState<Message[]>([])
  const [busy, setBusy] = useState(false)
  const controller = useRef<AbortController | null>(null)
  const transcript = useRef<HTMLDivElement>(null)
  const summary = useRef<Summary>({})

  useEffect(() => {
    let owner: string | undefined
    const { data } = createClient().auth.onAuthStateChange((event, session) => {
      const next = session?.user.id
      if (event === 'SIGNED_OUT' || (owner && owner !== next)) {
        controller.current?.abort()
        summary.current = {}
        setMessages([])
        setDraft('')
        setOpen(false)
      }
      owner = next
    })
    return () => {
      controller.current?.abort()
      data.subscription.unsubscribe()
    }
  }, [])
  useEffect(() => {
    const log = transcript.current
    if (open && log) log.scrollTop = log.scrollHeight
  }, [open, messages, busy])

  function setReply(content: string) {
    setMessages((previous) => {
      const next = { role: 'assistant' as const, content }
      return previous.at(-1)?.role === 'assistant'
        ? [...previous.slice(0, -1), next]
        : [...previous, next]
    })
  }

  async function send(text: string) {
    const content = text.trim()
    if (!content || controller.current) return
    const current = new AbortController()
    controller.current = current
    setBusy(true)
    setDraft('')
    const next = [...messages, { role: 'user' as const, content }]
    setMessages(next)
    let reply = ''
    try {
      const response = await fetch('/api/expense-agent/chat', {
        method: 'POST',
        signal: current.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: next.slice(-1), summary: summary.current }),
      })
      if (!response.headers.get('content-type')?.startsWith('text/plain')) throw new Error('Unexpected response')

      if (!response.body) throw new Error('Missing chat response')
      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      try {
        while (true) {
          const { value, done } = await reader.read()
          reply += decoder.decode(value, { stream: !done })
          if (reply && !current.signal.aborted) setReply(reply)
          if (done) break
        }
      } finally {
        reader.releaseLock()
      }
      if (reply && response.ok && !current.signal.aborted) summary.current = summarizeQuestion(summary.current, content)
      if (!reply && !current.signal.aborted) {
        setReply('Expense chat didn’t return a response. Please try again.')
      }
    } catch {
      if (!current.signal.aborted) {
        setReply(reply ? reply + '\nThe connection closed early. Please retry.' : 'Could not connect to Money chat. Please retry.')
      }
    } finally {
      if (controller.current === current) {
        controller.current = null
        setBusy(false)
      }
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void send(draft)
  }

  function onOpenChange(next: boolean) {
    setOpen(next)
    if (!next) controller.current?.abort()
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetTrigger
        render={
          <button
            type="button"
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-white/12 bg-zinc-950/90 px-3 text-xs font-medium text-zinc-300 transition-colors hover:border-white/25 hover:bg-white/[0.06] hover:text-white cursor-pointer"
          />
        }
      >
        <MessageCircle className="size-3.5" aria-hidden />
        <span>Ask AI</span>
      </SheetTrigger>
      <SheetContent className="gap-0 border-white/12 bg-[#0d0d10] text-zinc-100 data-[side=right]:w-full data-[side=right]:sm:max-w-md motion-reduce:transition-none">
        <SheetHeader className="border-b border-white/10 pr-14">
          <SheetTitle className="flex items-center gap-2 font-money-display text-white">
            <Sparkles className="size-4 text-zinc-300" aria-hidden /> Expense chat
          </SheetTitle>
          <SheetDescription className="text-xs text-zinc-400">
            Ask about spending, budgets, top items, and savings goals.
          </SheetDescription>
        </SheetHeader>
        <div ref={transcript} className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          {messages.length === 0 && (
            <div className="flex flex-wrap gap-2">
              {suggestions.map((question) => (
                <Button
                  key={question}
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-auto max-w-full whitespace-normal rounded-full border-white/12 bg-white/[0.03] py-1.5 px-3 text-left text-xs text-zinc-300 hover:bg-white/10 hover:text-white"
                  onClick={() => void send(question)}
                >
                  {question}
                </Button>
              ))}
            </div>
          )}
          <div role="log" aria-live="polite" aria-label="Expense chat messages" className="space-y-3">
            {messages.map((message, index) => (
              <div
                key={index}
                className={`max-w-[95%] whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                  message.role === 'user'
                    ? 'ml-auto w-fit rounded-br-md bg-white text-zinc-950 font-medium'
                    : 'rounded-bl-md border border-white/10 bg-white/[0.04] text-zinc-200'
                }`}
              >
                <span className="sr-only">{message.role === 'user' ? 'You: ' : 'Expense chat: '}</span>
                {message.content}
              </div>
            ))}
          </div>
          {busy && messages.at(-1)?.role !== 'assistant' && (
            <div
              role="status"
              className="mt-3 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 font-money-mono text-[11px] text-zinc-400"
            >
              Looking up your figures
              <span aria-hidden className="motion-safe:animate-pulse">•••</span>
            </div>
          )}
        </div>
        <form onSubmit={submit} className="flex gap-2 border-t border-white/10 p-4">
          <Input
            aria-label="Ask about your expenses"
            placeholder="Ask about your expenses…"
            value={draft}
            maxLength={1200}
            onChange={(event) => setDraft(event.target.value)}
            className="h-9 rounded-full border-white/12 bg-white/[0.03] px-4 text-sm text-white placeholder:text-zinc-600"
          />
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="submit"
                  size="icon-sm"
                  aria-label="Send question"
                  disabled={busy || !draft.trim()}
                  className="size-9 shrink-0 rounded-full bg-white text-zinc-950 hover:bg-zinc-200"
                />
              }
            >
              <Send className="size-3.5" aria-hidden />
            </TooltipTrigger>
            <TooltipContent>Send question</TooltipContent>
          </Tooltip>
        </form>
      </SheetContent>
    </Sheet>
  )
}
