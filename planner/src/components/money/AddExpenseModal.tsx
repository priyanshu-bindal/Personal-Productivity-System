'use client'

import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { format } from 'date-fns'
import {
  Banknote,
  Calendar as CalendarIcon,
  Check,
  ChevronDown,
  ChevronUp,
  CreditCard,
  FileText,
  HelpCircle,
  Landmark,
  MoreHorizontal,
  Search,
  Smartphone,
  WalletCards,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/ui/calendar'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useToast } from '@/components/ui/toast-provider'
import { addExpense, updateExpense } from '@/lib/money-actions'
import { displayTitle } from '@/lib/expense-insights/engine'
import { AnimatedAmount } from './AnimatedAmount'
import { CategoryIcons } from './category-icons'
import { ExpenseConfirmation } from './ExpenseCompanion'
import { cn } from '@/lib/utils'

export type EditableExpense = {
  id: string
  amount: number
  description: string
  category: string
  paymentMethod: string | null
  expense_date?: string
  date?: Date
  note?: string | null
}

interface AddExpenseModalProps {
  isOpen: boolean
  onClose: () => void
  expense?: EditableExpense | null
  onSuccess?: () => void
}

const CATEGORIES = [
  'Food', 'Transport', 'Shopping', 'Education', 'Entertainment',
  'Bills', 'Health', 'Travel', 'Personal', 'Subscriptions', 'Family', 'Other',
] as const

const PAYMENT_OPTIONS = [
  { value: 'Cash', label: 'Cash', icon: Banknote },
  { value: 'UPI', label: 'UPI', icon: Smartphone },
  { value: 'Debit Card', label: 'Debit', icon: CreditCard },
  { value: 'Credit Card', label: 'Credit', icon: WalletCards },
  { value: 'Bank Transfer', label: 'Bank', icon: Landmark },
  { value: 'Other', label: 'Other', icon: MoreHorizontal },
] as const

function useIsMobile() {
  const [isMobile, setIsMobile] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)')
    const sync = () => setIsMobile(mq.matches)
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [])
  return isMobile
}

function resolveInitialDate(expense?: EditableExpense | null) {
  if (!expense) return format(new Date(), 'yyyy-MM-dd')
  if (expense.expense_date) return expense.expense_date
  if (expense.date) return format(new Date(expense.date), 'yyyy-MM-dd')
  return format(new Date(), 'yyyy-MM-dd')
}

export function AddExpenseModal({ isOpen, onClose, expense, onSuccess }: AddExpenseModalProps) {
  const router = useRouter()
  const isEditing = !!expense
  const paymentLayoutId = useId()

  const [amount, setAmount] = useState('')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState<string>(CATEGORIES[0])
  const [paymentMethod, setPaymentMethod] = useState<string>(PAYMENT_OPTIONS[1].value)
  const [date, setDate] = useState(format(new Date(), 'yyyy-MM-dd'))
  const [note, setNote] = useState('')
  const [noteExpanded, setNoteExpanded] = useState(false)

  const [categoryOpen, setCategoryOpen] = useState(false)
  const [categorySearch, setCategorySearch] = useState('')
  const [dateOpen, setDateOpen] = useState(false)
  const categorySearchRef = useRef<HTMLInputElement>(null)

  const [isLoading, setIsLoading] = useState(false)
  const [confirmation, setConfirmation] = useState<
    | { kind: 'created'; data: Awaited<ReturnType<typeof addExpense>> & { paymentMethod: string } }
    | { kind: 'updated'; amount: number; description: string; category: string; paymentMethod: string }
    | null
  >(null)

  const reduceMotion = useReducedMotion()
  const isMobile = useIsMobile()
  const { error: showError } = useToast()

  useEffect(() => {
    if (!isOpen) return
    setConfirmation(null)
    setCategoryOpen(false)
    setDateOpen(false)
    setCategorySearch('')
    if (expense) {
      setAmount(String(expense.amount))
      setDescription(expense.description)
      const normalizedCat = displayTitle(expense.category)
      setCategory(CATEGORIES.includes(normalizedCat as (typeof CATEGORIES)[number]) ? normalizedCat : CATEGORIES[0])
      const validPayment = PAYMENT_OPTIONS.some((p) => p.value === expense.paymentMethod)
      setPaymentMethod(validPayment && expense.paymentMethod ? expense.paymentMethod : PAYMENT_OPTIONS[1].value)
      setDate(resolveInitialDate(expense))
      setNote(expense.note ?? '')
      setNoteExpanded(Boolean(expense.note?.trim()))
    } else {
      setAmount('')
      setDescription('')
      setCategory(CATEGORIES[0])
      setPaymentMethod(PAYMENT_OPTIONS[1].value)
      setDate(format(new Date(), 'yyyy-MM-dd'))
      setNote('')
      setNoteExpanded(false)
    }
  }, [isOpen, expense])

  useEffect(() => {
    if (categoryOpen) {
      const id = window.setTimeout(() => categorySearchRef.current?.focus(), 40)
      return () => window.clearTimeout(id)
    } else {
      setCategorySearch('')
    }
  }, [categoryOpen])

  const filteredCategories = useMemo(() => {
    const q = categorySearch.trim().toLowerCase()
    if (!q) return CATEGORIES
    return CATEGORIES.filter((cat) => cat.toLowerCase().includes(q))
  }, [categorySearch])

  const selectedDateObj = useMemo(() => new Date(`${date}T12:00:00`), [date])
  const parsedAmount = Number.parseFloat(amount)
  const hasValidAmount = Number.isFinite(parsedAmount) && parsedAmount > 0

  function handleAmountChange(raw: string) {
    if (raw === '') {
      setAmount('')
      return
    }
    const cleaned = raw.replace(/[^0-9.]/g, '')
    const parts = cleaned.split('.')
    if (parts.length > 2) return
    if (parts[1] && parts[1].length > 2) return
    setAmount(cleaned)
  }

  function stepAmount(delta: number) {
    const base = Number.isFinite(parsedAmount) ? parsedAmount : 0
    const next = Math.max(0, Math.round((base + delta) * 100) / 100)
    setAmount(next === 0 ? '' : String(next))
  }

  function close() {
    if (isLoading) return
    setCategoryOpen(false)
    setDateOpen(false)
    setConfirmation(null)
    onClose()
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isLoading) return
    if (!hasValidAmount || !description.trim()) return

    setIsLoading(true)
    try {
      if (expense) {
        await updateExpense(expense.id, {
          amount: parsedAmount,
          description: description.trim(),
          category,
          paymentMethod,
          date,
          note: note.trim() || undefined,
        })
        setConfirmation({
          kind: 'updated',
          amount: parsedAmount,
          description: description.trim(),
          category,
          paymentMethod,
        })
        router.refresh()
        onSuccess?.()
      } else {
        const result = await addExpense({
          amount: parsedAmount,
          description: description.trim(),
          category,
          paymentMethod,
          date: new Date(date + 'T12:00:00'),
          note: note.trim() || undefined,
        })
        setConfirmation({ kind: 'created', data: { ...result, paymentMethod } })
        setAmount('')
        setDescription('')
        setCategory(CATEGORIES[0])
        setNote('')
        setNoteExpanded(false)
        router.refresh()
        onSuccess?.()
      }
    } catch (err) {
      console.error(err)
      showError(
        expense ? "Couldn't update expense" : "Couldn't add expense",
        'Please try again.'
      )
    } finally {
      setIsLoading(false)
    }
  }

  const SelectedCategoryIcon = CategoryIcons[category] ?? HelpCircle
  const confirmedCategory = confirmation
    ? confirmation.kind === 'created'
      ? displayTitle(confirmation.data.expense.category)
      : displayTitle(confirmation.category)
    : ''
  const ConfirmedCategoryIcon = CategoryIcons[confirmedCategory] ?? HelpCircle

  return (
    <DialogPrimitive.Root open={isOpen} onOpenChange={(open) => !open && close()}>
      <AnimatePresence>
        {isOpen && (
          <DialogPrimitive.Portal keepMounted>
            <DialogPrimitive.Backdrop
              render={
                <motion.div
                  initial={reduceMotion ? false : { opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={reduceMotion ? undefined : { opacity: 0 }}
                  transition={{ duration: 0.16 }}
                  className="fixed inset-0 z-50 bg-black/75"
                />
              }
            />

            <DialogPrimitive.Popup
              render={
                <motion.div
                  initial={
                    reduceMotion
                      ? false
                      : isMobile
                        ? { y: '100%' }
                        : { opacity: 0, scale: 0.96, y: 6 }
                  }
                  animate={isMobile ? { y: 0 } : { opacity: 1, scale: 1, y: 0 }}
                  exit={
                    reduceMotion
                      ? undefined
                      : isMobile
                        ? { y: '100%' }
                        : { opacity: 0, scale: 0.97, y: 4 }
                  }
                  transition={
                    reduceMotion
                      ? { duration: 0 }
                      : isMobile
                        ? { type: 'spring', stiffness: 380, damping: 36 }
                        : { duration: 0.18, ease: [0.22, 1, 0.36, 1] }
                  }
                  drag={isMobile && !isLoading ? 'y' : false}
                  dragConstraints={{ top: 0 }}
                  dragElastic={{ top: 0, bottom: 0.35 }}
                  onDragEnd={(_, info) => {
                    if (isMobile && (info.offset.y > 90 || info.velocity.y > 450)) {
                      close()
                    }
                  }}
                  className={cn(
                    'fixed z-50 flex flex-col w-full bg-[#0d0d10] text-zinc-100 border border-white/12 shadow-2xl outline-none overflow-hidden',
                    isMobile
                      ? 'inset-x-0 bottom-0 max-h-[90dvh] rounded-t-[24px] border-b-0'
                      : 'top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[calc(100%-2rem)] max-w-[500px] max-h-[calc(100dvh-2rem)] rounded-[20px]'
                  )}
                />
              }
            >
              {isMobile && (
                <div
                  className="flex shrink-0 justify-center pt-2 pb-0.5 cursor-grab active:cursor-grabbing"
                  aria-hidden
                >
                  <span className="h-1 w-9 rounded-full bg-white/20" />
                </div>
              )}

              <AnimatePresence mode="wait" initial={false}>
                {confirmation ? (
                  <motion.div
                    key="confirmation"
                    initial={reduceMotion ? false : { opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduceMotion ? undefined : { opacity: 0 }}
                    transition={{ duration: reduceMotion ? 0 : 0.18, ease: [0.22, 1, 0.36, 1] }}
                    className="flex flex-col max-h-[inherit]"
                  >
                    <div className="flex shrink-0 items-center gap-3 border-b border-white/10 px-5 py-3.5">
                      <span className="grid size-8 shrink-0 place-items-center rounded-full border border-emerald-400/25 bg-emerald-500/12 text-emerald-300">
                        <svg viewBox="0 0 24 24" className="size-4" aria-hidden>
                          <motion.path
                            d="m5 12 4 4L19 6"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2.4"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            initial={reduceMotion ? false : { pathLength: 0 }}
                            animate={{ pathLength: 1 }}
                            transition={{ duration: reduceMotion ? 0 : 0.36, ease: [0.22, 1, 0.36, 1] }}
                          />
                        </svg>
                      </span>
                      <DialogPrimitive.Title className="flex-1 font-money-mono text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                        {confirmation.kind === 'updated' ? 'Expense updated' : 'Expense recorded'}
                      </DialogPrimitive.Title>
                      <Tooltip>
                        <TooltipTrigger
                          render={
                            <DialogPrimitive.Close
                              render={
                                <Button
                                  variant="ghost"
                                  size="icon-sm"
                                  aria-label="Close modal"
                                  className="size-8 rounded-full text-zinc-400 hover:bg-white/10 hover:text-white"
                                />
                              }
                            />
                          }
                        >
                          <X className="size-4" aria-hidden />
                        </TooltipTrigger>
                        <TooltipContent>Close</TooltipContent>
                      </Tooltip>
                    </div>

                    <div className="money-dark-scrollbar flex-1 overflow-y-auto px-5 py-4 space-y-3.5">
                      <div className="space-y-2 rounded-xl border border-white/10 bg-white/[0.03] p-4">
                        <p className="break-words text-sm font-medium text-zinc-200 leading-snug">
                          {displayTitle(
                            confirmation.kind === 'created'
                              ? confirmation.data.expense.description
                              : confirmation.description
                          )}
                        </p>
                        <p className="font-money-display text-3xl font-semibold leading-none tracking-tight text-white">
                          <AnimatedAmount
                            animateOnMount
                            amount={
                              confirmation.kind === 'created'
                                ? Number(confirmation.data.expense.amount)
                                : confirmation.amount
                            }
                          />
                        </p>
                        <div className="flex flex-wrap gap-1.5 pt-1 text-[11px] text-zinc-400">
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-zinc-300">
                            <ConfirmedCategoryIcon className="size-3" aria-hidden />
                            {confirmedCategory}
                          </span>
                          <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 font-money-mono">
                            {confirmation.kind === 'created'
                              ? confirmation.data.paymentMethod
                              : confirmation.paymentMethod}
                          </span>
                        </div>
                      </div>

                      {confirmation.kind === 'created' && (
                        <>
                          <ExpenseConfirmation
                            key={confirmation.data.expense.id}
                            id={confirmation.data.expense.id}
                            insight={confirmation.data.insight}
                          />
                          {confirmation.data.insight.goalNote && (
                            <p
                              className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs text-zinc-300"
                              aria-live="polite"
                            >
                              {confirmation.data.insight.goalNote}
                            </p>
                          )}
                        </>
                      )}
                    </div>

                    <div
                      className={cn(
                        'shrink-0 flex items-center justify-end gap-2 border-t border-white/10 bg-[#0d0d10] px-5 py-3',
                        isMobile && 'pb-[max(0.75rem,env(safe-area-inset-bottom))]'
                      )}
                    >
                      {confirmation.kind === 'created' && (
                        <motion.button
                          type="button"
                          whileTap={reduceMotion ? undefined : { scale: 0.97 }}
                          onClick={() => setConfirmation(null)}
                          className="h-8 rounded-full border border-white/15 px-3.5 text-xs font-medium text-zinc-200 hover:bg-white/10 transition-colors cursor-pointer"
                        >
                          Add another
                        </motion.button>
                      )}
                      <motion.button
                        type="button"
                        autoFocus
                        whileTap={reduceMotion ? undefined : { scale: 0.97 }}
                        onClick={close}
                        className="h-8 rounded-full bg-white px-5 text-xs font-medium text-zinc-950 hover:bg-zinc-200 transition-colors cursor-pointer"
                      >
                        Done
                      </motion.button>
                    </div>
                  </motion.div>
                ) : (
                  <motion.form
                    key="form"
                    onSubmit={handleSubmit}
                    initial={reduceMotion ? false : { opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={reduceMotion ? undefined : { opacity: 0 }}
                    transition={{ duration: reduceMotion ? 0 : 0.14 }}
                    className="flex flex-col max-h-[inherit]"
                  >
                    {/* Compact Header */}
                    <div className="flex shrink-0 items-center justify-between border-b border-white/10 px-5 py-3">
                      <div className="min-w-0">
                        <DialogPrimitive.Title className="font-money-display text-base font-semibold tracking-tight text-white leading-tight">
                          {isEditing ? 'Edit Expense' : 'Add Expense'}
                        </DialogPrimitive.Title>
                        <p className="text-[11px] text-zinc-500 mt-0.5 truncate">
                          {isEditing ? 'Modify recorded transaction.' : 'Quick entry into your ledger.'}
                        </p>
                      </div>
                      <Tooltip>
                        <TooltipTrigger
                          render={
                            <DialogPrimitive.Close
                              render={
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-sm"
                                  aria-label="Close modal"
                                  className="size-8 rounded-full text-zinc-400 hover:bg-white/10 hover:text-white"
                                />
                              }
                            />
                          }
                        >
                          <X className="size-4" aria-hidden />
                        </TooltipTrigger>
                        <TooltipContent>Close</TooltipContent>
                      </Tooltip>
                    </div>

                    {/* Compact Form Body */}
                    <div className="money-dark-scrollbar flex-1 overflow-y-auto px-5 py-3.5 space-y-3">
                      {/* Prominent Compact Amount Box */}
                      <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 transition-[border-color,box-shadow] duration-150 focus-within:border-white/35 focus-within:ring-2 focus-within:ring-white/10">
                        <div className="flex items-center justify-between gap-2">
                          <label
                            htmlFor="money-expense-amount"
                            className="font-money-mono text-[10px] uppercase tracking-[0.12em] text-zinc-500"
                          >
                            Amount
                          </label>
                          <div className="flex items-center gap-2">
                            {hasValidAmount && (
                              <span className="font-money-display text-xs font-medium text-zinc-400">
                                <AnimatedAmount amount={parsedAmount} />
                              </span>
                            )}
                            <span className="rounded-md border border-white/10 bg-white/[0.04] px-1.5 py-0.5 font-money-mono text-[9px] uppercase tracking-wider text-zinc-400">
                              INR
                            </span>
                          </div>
                        </div>
                        <div className="mt-1 flex items-center gap-2">
                          <span className="font-money-display text-xl font-medium text-zinc-500 select-none">
                            ₹
                          </span>
                          <input
                            id="money-expense-amount"
                            type="text"
                            inputMode="decimal"
                            value={amount}
                            onChange={(e) => handleAmountChange(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'ArrowUp') {
                                e.preventDefault()
                                stepAmount(e.shiftKey ? 1 : 10)
                              } else if (e.key === 'ArrowDown') {
                                e.preventDefault()
                                stepAmount(e.shiftKey ? -1 : -10)
                              }
                            }}
                            placeholder="0.00"
                            required
                            autoFocus
                            className="min-w-0 flex-1 bg-transparent font-money-display text-[28px] font-semibold leading-tight tracking-tight text-white placeholder:text-zinc-600 focus:outline-none tabular-nums"
                          />
                          <div
                            className="flex flex-col overflow-hidden rounded-lg border border-white/10 bg-white/[0.03] shrink-0"
                            role="group"
                            aria-label="Adjust amount"
                          >
                            <Tooltip>
                              <TooltipTrigger
                                render={
                                  <motion.button
                                    type="button"
                                    aria-label="Increase amount by ₹10"
                                    whileTap={reduceMotion ? undefined : { scale: 0.9 }}
                                    onClick={() => stepAmount(10)}
                                    className="flex h-4 w-6 items-center justify-center text-zinc-400 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
                                  />
                                }
                              >
                                <ChevronUp className="size-3" aria-hidden />
                              </TooltipTrigger>
                              <TooltipContent side="left">+₹10</TooltipContent>
                            </Tooltip>
                            <span className="h-px w-full bg-white/[0.08]" aria-hidden />
                            <Tooltip>
                              <TooltipTrigger
                                render={
                                  <motion.button
                                    type="button"
                                    aria-label="Decrease amount by ₹10"
                                    whileTap={reduceMotion ? undefined : { scale: 0.9 }}
                                    onClick={() => stepAmount(-10)}
                                    className="flex h-4 w-6 items-center justify-center text-zinc-400 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
                                  />
                                }
                              >
                                <ChevronDown className="size-3" aria-hidden />
                              </TooltipTrigger>
                              <TooltipContent side="left">-₹10</TooltipContent>
                            </Tooltip>
                          </div>
                        </div>
                      </div>

                      {/* Description */}
                      <div className="space-y-1">
                        <label
                          htmlFor="money-expense-desc"
                          className="block font-money-mono text-[10px] uppercase tracking-[0.1em] text-zinc-500"
                        >
                          Description
                        </label>
                        <input
                          id="money-expense-desc"
                          value={description}
                          onChange={(e) => setDescription(e.target.value)}
                          placeholder="e.g., Specialty coffee, Metro pass"
                          required
                          className="h-9 w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 text-xs sm:text-sm text-white placeholder:text-zinc-600 transition-[border-color,box-shadow] duration-150 focus:border-white/35 focus:ring-2 focus:ring-white/10 focus:outline-none"
                        />
                      </div>

                      {/* Equal 2-column Category & Date */}
                      <div className="grid grid-cols-2 gap-2.5">
                        {/* Custom Category Popover */}
                        <div className="space-y-1 min-w-0">
                          <span className="block font-money-mono text-[10px] uppercase tracking-[0.1em] text-zinc-500">
                            Category
                          </span>
                          <Popover open={categoryOpen} onOpenChange={setCategoryOpen}>
                            <PopoverTrigger
                              render={
                                <button
                                  type="button"
                                  aria-label="Select category"
                                  className="flex h-9 w-full items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 text-xs font-medium text-zinc-100 transition-[border-color,background-color] duration-150 hover:border-white/20 hover:bg-white/[0.05] focus-visible:border-white/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/10 cursor-pointer"
                                />
                              }
                            >
                              <span className="flex items-center gap-2 min-w-0">
                                <SelectedCategoryIcon className="size-3.5 text-zinc-400 shrink-0" aria-hidden />
                                <span className="truncate">{category}</span>
                              </span>
                              <ChevronDown
                                className={cn(
                                  'size-3.5 text-zinc-500 shrink-0 transition-transform duration-150',
                                  categoryOpen && 'rotate-180'
                                )}
                                aria-hidden
                              />
                            </PopoverTrigger>
                            <PopoverContent
                              align="start"
                              sideOffset={6}
                              collisionAvoidance={{ side: 'flip', align: 'shift' }}
                              className="z-[60] w-[230px] rounded-xl border border-white/12 bg-[#121216] p-1.5 text-zinc-100 shadow-2xl ring-0"
                            >
                              <div className="relative mb-1.5">
                                <Search
                                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 size-3 text-zinc-500"
                                  aria-hidden
                                />
                                <input
                                  ref={categorySearchRef}
                                  type="text"
                                  value={categorySearch}
                                  onChange={(e) => setCategorySearch(e.target.value)}
                                  placeholder="Search category…"
                                  aria-label="Search categories"
                                  className="h-7 w-full rounded-lg border border-white/10 bg-white/[0.03] pl-7 pr-2 text-xs text-white placeholder:text-zinc-500 focus:border-white/25 focus:outline-none"
                                />
                              </div>
                              <div className="money-dark-scrollbar max-h-[200px] overflow-y-auto space-y-0.5">
                                {filteredCategories.length === 0 ? (
                                  <p className="px-2 py-3 text-center text-[11px] text-zinc-500">
                                    No matching category
                                  </p>
                                ) : (
                                  filteredCategories.map((cat) => {
                                    const Icon = CategoryIcons[cat] ?? HelpCircle
                                    const selected = category === cat
                                    return (
                                      <button
                                        key={cat}
                                        type="button"
                                        onClick={() => {
                                          setCategory(cat)
                                          setCategoryOpen(false)
                                        }}
                                        className={cn(
                                          'flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-xs transition-colors cursor-pointer',
                                          selected
                                            ? 'bg-white text-zinc-950 font-medium'
                                            : 'text-zinc-300 hover:bg-white/[0.07] hover:text-white'
                                        )}
                                      >
                                        <span className="flex items-center gap-2 min-w-0">
                                          <Icon
                                            className={cn(
                                              'size-3.5 shrink-0',
                                              selected ? 'text-zinc-900' : 'text-zinc-400'
                                            )}
                                            aria-hidden
                                          />
                                          <span className="truncate">{cat}</span>
                                        </span>
                                        {selected && <Check className="size-3.5 shrink-0" aria-hidden />}
                                      </button>
                                    )
                                  })
                                )}
                              </div>
                            </PopoverContent>
                          </Popover>
                        </div>

                        {/* Styled Calendar Date Picker */}
                        <div className="space-y-1 min-w-0">
                          <span className="block font-money-mono text-[10px] uppercase tracking-[0.1em] text-zinc-500">
                            Date
                          </span>
                          <Popover open={dateOpen} onOpenChange={setDateOpen}>
                            <PopoverTrigger
                              render={
                                <button
                                  type="button"
                                  aria-label="Select date"
                                  className="flex h-9 w-full items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 font-money-mono text-xs text-zinc-100 transition-[border-color,background-color] duration-150 hover:border-white/20 hover:bg-white/[0.05] focus-visible:border-white/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/10 cursor-pointer"
                                />
                              }
                            >
                              <span className="flex items-center gap-2 min-w-0">
                                <CalendarIcon className="size-3.5 text-zinc-400 shrink-0" aria-hidden />
                                <span className="truncate">
                                  {format(selectedDateObj, 'MMM d, yyyy')}
                                </span>
                              </span>
                              <ChevronDown
                                className={cn(
                                  'size-3.5 text-zinc-500 shrink-0 transition-transform duration-150',
                                  dateOpen && 'rotate-180'
                                )}
                                aria-hidden
                              />
                            </PopoverTrigger>
                            <PopoverContent
                              align="end"
                              sideOffset={6}
                              collisionAvoidance={{ side: 'flip', align: 'shift' }}
                              className="z-[60] w-auto rounded-xl border border-white/12 bg-[#121216] p-2 text-zinc-100 shadow-2xl ring-0"
                            >
                              <Calendar
                                mode="single"
                                selected={selectedDateObj}
                                onSelect={(d) => {
                                  if (d) {
                                    setDate(format(d, 'yyyy-MM-dd'))
                                    setDateOpen(false)
                                  }
                                }}
                                className="bg-transparent p-1 [--cell-size:1.9rem]"
                                classNames={{
                                  caption_label: 'text-xs font-medium text-zinc-100',
                                  weekday: 'flex-1 text-[10px] font-money-mono text-zinc-500',
                                  today: 'rounded-md bg-white/[0.08] text-white',
                                  outside: 'text-zinc-600 opacity-60',
                                }}
                              />
                              <div className="flex items-center justify-between gap-1.5 border-t border-white/10 pt-2 mt-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const d = new Date()
                                    d.setDate(d.getDate() - 1)
                                    setDate(format(d, 'yyyy-MM-dd'))
                                    setDateOpen(false)
                                  }}
                                  className="flex-1 rounded-lg border border-white/10 bg-white/[0.03] py-1 text-[11px] font-medium text-zinc-300 hover:bg-white/[0.08] hover:text-white transition-colors cursor-pointer"
                                >
                                  Yesterday
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDate(format(new Date(), 'yyyy-MM-dd'))
                                    setDateOpen(false)
                                  }}
                                  className="flex-1 rounded-lg bg-white py-1 text-[11px] font-medium text-zinc-950 hover:bg-zinc-200 transition-colors cursor-pointer"
                                >
                                  Today
                                </button>
                              </div>
                            </PopoverContent>
                          </Popover>
                        </div>
                      </div>

                      {/* 3x2 Payment Method Grid */}
                      <div className="space-y-1.5">
                        <span className="block font-money-mono text-[10px] uppercase tracking-[0.1em] text-zinc-500">
                          Payment Method
                        </span>
                        <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Payment Method">
                          {PAYMENT_OPTIONS.map((option) => {
                            const Icon = option.icon
                            const selected = paymentMethod === option.value
                            return (
                              <motion.button
                                key={option.value}
                                type="button"
                                role="radio"
                                aria-checked={selected}
                                aria-label={option.value}
                                whileTap={reduceMotion ? undefined : { scale: 0.97 }}
                                onClick={() => setPaymentMethod(option.value)}
                                className={cn(
                                  'relative flex h-9 items-center justify-center gap-1.5 rounded-xl border px-2 text-xs font-medium transition-colors duration-150 cursor-pointer overflow-hidden',
                                  selected
                                    ? 'border-white text-zinc-950'
                                    : 'border-white/[0.08] bg-white/[0.03] text-zinc-400 hover:border-white/18 hover:bg-white/[0.06] hover:text-zinc-200'
                                )}
                              >
                                {selected && (
                                  <motion.span
                                    layoutId={paymentLayoutId}
                                    transition={
                                      reduceMotion
                                        ? { duration: 0 }
                                        : { type: 'spring', stiffness: 440, damping: 34 }
                                    }
                                    className="absolute inset-0 bg-white"
                                    aria-hidden
                                  />
                                )}
                                <Icon className="relative z-10 size-3.5 shrink-0" aria-hidden />
                                <span className="relative z-10 truncate">{option.label}</span>
                              </motion.button>
                            )
                          })}
                        </div>
                      </div>

                      {/* Compact Expandable Optional Note */}
                      <div>
                        {!noteExpanded ? (
                          <button
                            type="button"
                            onClick={() => setNoteExpanded(true)}
                            className="inline-flex items-center gap-1.5 rounded-lg px-1 py-0.5 text-[11px] font-medium text-zinc-500 hover:text-zinc-300 transition-colors cursor-pointer"
                          >
                            <FileText className="size-3" aria-hidden />
                            <span>+ Add note</span>
                          </button>
                        ) : (
                          <motion.div
                            initial={reduceMotion ? false : { opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            transition={{ duration: reduceMotion ? 0 : 0.16, ease: [0.22, 1, 0.36, 1] }}
                            className="space-y-1 overflow-hidden"
                          >
                            <div className="flex items-center justify-between">
                              <label
                                htmlFor="money-expense-note"
                                className="font-money-mono text-[10px] uppercase tracking-[0.1em] text-zinc-500"
                              >
                                Note <span className="text-zinc-600">(optional)</span>
                              </label>
                              {!note.trim() && (
                                <button
                                  type="button"
                                  onClick={() => setNoteExpanded(false)}
                                  className="text-[10px] text-zinc-500 hover:text-zinc-300 cursor-pointer"
                                >
                                  Hide
                                </button>
                              )}
                            </div>
                            <textarea
                              id="money-expense-note"
                              value={note}
                              onChange={(e) => setNote(e.target.value)}
                              placeholder="Additional details…"
                              rows={2}
                              autoFocus={!isEditing}
                              className="money-dark-scrollbar w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs text-white placeholder:text-zinc-600 transition-[border-color,box-shadow] duration-150 focus:border-white/35 focus:ring-2 focus:ring-white/10 focus:outline-none resize-none"
                            />
                          </motion.div>
                        )}
                      </div>
                    </div>

                    {/* Fixed Modal Footer */}
                    <div
                      className={cn(
                        'shrink-0 flex items-center justify-end gap-2 border-t border-white/10 bg-[#0d0d10] px-5 py-3',
                        isMobile && 'pb-[max(0.75rem,env(safe-area-inset-bottom))]'
                      )}
                    >
                      <motion.button
                        type="button"
                        onClick={close}
                        disabled={isLoading}
                        whileTap={reduceMotion ? undefined : { scale: 0.97 }}
                        className="h-9 rounded-full px-4 text-xs font-medium text-zinc-400 hover:bg-white/[0.07] hover:text-white transition-colors cursor-pointer disabled:opacity-45"
                      >
                        Cancel
                      </motion.button>
                      <motion.button
                        type="submit"
                        disabled={isLoading || !hasValidAmount || !description.trim()}
                        whileHover={reduceMotion ? undefined : { scale: 1.01 }}
                        whileTap={reduceMotion ? undefined : { scale: 0.97 }}
                        className="inline-flex h-9 min-w-[126px] items-center justify-center rounded-full bg-white px-5 text-xs font-medium text-zinc-950 shadow-sm transition-colors hover:bg-zinc-200 disabled:opacity-40 cursor-pointer"
                      >
                        {isLoading ? (
                          <span className="inline-flex items-center gap-2">
                            <span className="size-3 rounded-full border-2 border-zinc-950/30 border-t-zinc-950 animate-spin" />
                            {isEditing ? 'Saving…' : 'Recording…'}
                          </span>
                        ) : isEditing ? (
                          'Save Changes'
                        ) : (
                          'Save Expense'
                        )}
                      </motion.button>
                    </div>
                  </motion.form>
                )}
              </AnimatePresence>
            </DialogPrimitive.Popup>
          </DialogPrimitive.Portal>
        )}
      </AnimatePresence>
    </DialogPrimitive.Root>
  )
}
