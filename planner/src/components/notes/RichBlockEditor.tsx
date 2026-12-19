'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import {
  Bold,
  Check,
  CheckSquare,
  Code2,
  Copy,
  Eye,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  List,
  ListOrdered,
  Minus,
  Pencil,
  Plus,
  Quote,
  Slash,
  Trash2,
  Type,
  type LucideIcon,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  createEmptyBlock,
  parseMarkdownBlocks,
  serializeMarkdownBlocks,
  type BlockType,
  type EditorBlock,
} from '@/lib/notes-types'

interface SlashCommandItem {
  type: BlockType
  label: string
  description: string
  shortcut: string
  icon: LucideIcon
}

const SLASH_COMMANDS: readonly SlashCommandItem[] = [
  { type: 'paragraph', label: 'Text', description: 'Plain body paragraph', shortcut: 'p', icon: Type },
  { type: 'h1', label: 'Heading 1', description: 'Large section title', shortcut: '# ', icon: Heading1 },
  { type: 'h2', label: 'Heading 2', description: 'Medium subsection', shortcut: '## ', icon: Heading2 },
  { type: 'h3', label: 'Heading 3', description: 'Compact heading', shortcut: '### ', icon: Heading3 },
  { type: 'todo', label: 'Checklist', description: 'Trackable to-do item', shortcut: '[] ', icon: CheckSquare },
  { type: 'bullet', label: 'Bullet List', description: 'Unordered list item', shortcut: '- ', icon: List },
  { type: 'numbered', label: 'Numbered List', description: 'Ordered list item', shortcut: '1. ', icon: ListOrdered },
  { type: 'code', label: 'Code Block', description: 'Monospace snippet', shortcut: '```', icon: Code2 },
  { type: 'quote', label: 'Quote', description: 'Highlighted callout', shortcut: '> ', icon: Quote },
  { type: 'divider', label: 'Divider', description: 'Visual section break', shortcut: '---', icon: Minus },
]

const CODE_LANGUAGES = ['ts', 'tsx', 'js', 'py', 'sql', 'bash', 'json', 'css', 'text'] as const

function autoResizeTextarea(el: HTMLTextAreaElement | null) {
  if (!el) return
  el.style.height = '0px'
  el.style.height = `${Math.max(el.scrollHeight, 24)}px`
}

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const tokens: React.ReactNode[] = []
  const pattern = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|https?:\/\/[^\s)]+)/g
  let lastIndex = 0
  let match: RegExpExecArray | null

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index))
    }
    const token = match[0]
    const key = `${match.index}_${token.length}`
    if (token.startsWith('`') && token.endsWith('`')) {
      tokens.push(
        <code
          key={key}
          className="rounded bg-white/[0.08] px-1.5 py-0.5 font-mono text-[0.86em] text-blue-300 break-all"
        >
          {token.slice(1, -1)}
        </code>
      )
    } else if (token.startsWith('**') && token.endsWith('**')) {
      tokens.push(
        <strong key={key} className="font-semibold text-zinc-100">
          {token.slice(2, -2)}
        </strong>
      )
    } else if (token.startsWith('*') && token.endsWith('*')) {
      tokens.push(
        <em key={key} className="italic text-zinc-200">
          {token.slice(1, -1)}
        </em>
      )
    } else if (token.startsWith('http://') || token.startsWith('https://')) {
      tokens.push(
        <a
          key={key}
          href={token}
          target="_blank"
          rel="noopener noreferrer"
          className="text-blue-400 underline underline-offset-2 hover:text-blue-300 break-all"
          onClick={e => e.stopPropagation()}
        >
          {token}
        </a>
      )
    }
    lastIndex = pattern.lastIndex
  }

  if (lastIndex < text.length) {
    tokens.push(text.slice(lastIndex))
  }

  return tokens.length > 0 ? tokens : [text]
}

interface BlockRowProps {
  block: EditorBlock
  index: number
  numberedIndex: number
  isActive: boolean
  reduceMotion: boolean
  registerInputRef: (blockId: string, el: HTMLTextAreaElement | null) => void
  onFocusBlock: (blockId: string) => void
  onChangeText: (blockId: string, value: string, cursorPos: number) => void
  onToggleTodo: (blockId: string) => void
  onChangeLanguage: (blockId: string, language: string) => void
  onKeyDown: (e: React.KeyboardEvent<HTMLTextAreaElement>, block: EditorBlock, index: number) => void
  onPasteBlock: (e: React.ClipboardEvent<HTMLTextAreaElement>, block: EditorBlock, index: number) => void
  onDeleteBlock: (blockId: string) => void
  onOpenSlashAtBlock: (blockId: string) => void
}

const BlockRow = React.memo(function BlockRow({
  block,
  index,
  numberedIndex,
  isActive,
  reduceMotion,
  registerInputRef,
  onFocusBlock,
  onChangeText,
  onToggleTodo,
  onChangeLanguage,
  onKeyDown,
  onPasteBlock,
  onDeleteBlock,
  onOpenSlashAtBlock,
}: BlockRowProps) {
  const localRef = useRef<HTMLTextAreaElement | null>(null)
  const [copied, setCopied] = useState(false)

  const setRef = useCallback(
    (el: HTMLTextAreaElement | null) => {
      localRef.current = el
      registerInputRef(block.id, el)
      if (el) autoResizeTextarea(el)
    },
    [block.id, registerInputRef]
  )

  useEffect(() => {
    const el = localRef.current
    if (!el) return
    autoResizeTextarea(el)
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      autoResizeTextarea(el)
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [block.text, block.type])

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(block.text)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      // Clipboard write might be blocked in non-secure contexts
    }
  }

  if (block.type === 'divider') {
    return (
      <div
        className={cn(
          'group/blk relative flex min-w-0 items-center gap-2 py-2.5 rounded-lg transition-colors',
          isActive && 'bg-white/[0.02]'
        )}
        onClick={() => onFocusBlock(block.id)}
      >
        <div className="h-px flex-1 bg-white/10" />
        <button
          type="button"
          onClick={e => {
            e.stopPropagation()
            onDeleteBlock(block.id)
          }}
          aria-label="Remove divider"
          className="opacity-0 group-hover/blk:opacity-100 focus:opacity-100 rounded-md p-1 text-zinc-500 hover:bg-white/[0.06] hover:text-zinc-200 transition-opacity"
        >
          <Trash2 className="size-3.5" />
        </button>
      </div>
    )
  }

  if (block.type === 'code') {
    return (
      <div
        className={cn(
          'group/blk min-w-0 w-full max-w-full rounded-xl border bg-[#0b0b0e] transition-colors',
          isActive ? 'border-blue-400/35' : 'border-white/10'
        )}
      >
        <div className="flex items-center justify-between gap-2 border-b border-white/[0.07] px-3 py-1.5 text-[11px] text-zinc-400">
          <div className="flex items-center gap-2 min-w-0">
            <Code2 className="size-3.5 shrink-0 text-blue-400" />
            <Select
              value={block.language || 'ts'}
              onValueChange={val => val && onChangeLanguage(block.id, val)}
            >
              <SelectTrigger
                aria-label="Code language"
                size="sm"
                className="h-6 border-white/10 bg-[#141418] px-2 font-mono text-[11px] text-zinc-300 hover:bg-white/[0.06]"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent align="start" className="min-w-24 border-white/12 bg-[#141416] text-zinc-100">
                {CODE_LANGUAGES.map(lang => (
                  <SelectItem key={lang} value={lang} className="font-mono text-xs">
                    {lang}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleCopyCode}
              className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100 transition-colors"
            >
              {copied ? <Check className="size-3 text-emerald-400" /> : <Copy className="size-3" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
            <button
              type="button"
              onClick={() => onDeleteBlock(block.id)}
              aria-label="Delete code block"
              className="rounded-md p-1 text-zinc-500 hover:bg-white/[0.06] hover:text-rose-300 transition-colors"
            >
              <Trash2 className="size-3" />
            </button>
          </div>
        </div>
        <div className="min-w-0 w-full overflow-x-auto p-3">
          <textarea
            ref={setRef}
            value={block.text}
            rows={2}
            spellCheck={false}
            placeholder="Write or paste code… (Cmd/Ctrl+Enter to exit block)"
            onFocus={() => onFocusBlock(block.id)}
            onChange={e => {
              autoResizeTextarea(e.currentTarget)
              onChangeText(block.id, e.currentTarget.value, e.currentTarget.selectionStart ?? 0)
            }}
            onKeyDown={e => onKeyDown(e, block, index)}
            className="block w-full min-w-0 max-w-full resize-none bg-transparent font-mono text-[13px] leading-6 text-zinc-200 placeholder:text-zinc-600 outline-none whitespace-pre overflow-x-auto"
          />
        </div>
      </div>
    )
  }

  const textStyle =
    block.type === 'h1'
      ? 'text-xl sm:text-2xl font-semibold tracking-tight text-zinc-50 leading-snug'
      : block.type === 'h2'
        ? 'text-lg sm:text-xl font-semibold tracking-tight text-zinc-100 leading-snug'
        : block.type === 'h3'
          ? 'text-base sm:text-[17px] font-semibold text-zinc-100 leading-snug'
          : block.type === 'quote'
            ? 'text-[14px] sm:text-[15px] italic text-zinc-300 leading-relaxed'
            : 'text-[14px] sm:text-[15px] text-zinc-200 leading-relaxed'

  const placeholder =
    block.type === 'h1'
      ? 'Heading 1'
      : block.type === 'h2'
        ? 'Heading 2'
        : block.type === 'h3'
          ? 'Heading 3'
          : block.type === 'todo'
            ? 'To-do item'
            : block.type === 'quote'
              ? 'Quote or callout…'
              : index === 0
                ? 'Start writing, or type "/" for commands…'
                : "Type '/' for commands"

  return (
    <div
      className={cn(
        'group/blk relative flex min-w-0 w-full max-w-full items-start gap-2 rounded-lg px-1.5 py-0.5 transition-colors',
        block.type === 'quote' && 'border-l-2 border-blue-400/50 bg-blue-500/[0.04] pl-3 py-1.5 rounded-l-none',
        isActive && block.type !== 'quote' && 'bg-white/[0.02]'
      )}
    >
      {/* Quick block menu trigger */}
      <button
        type="button"
        tabIndex={-1}
        aria-label="Insert or change block"
        title="Block commands (/)"
        onClick={() => onOpenSlashAtBlock(block.id)}
        className="mt-1 hidden sm:inline-flex size-5 shrink-0 items-center justify-center rounded text-zinc-600 opacity-0 group-hover/blk:opacity-100 focus:opacity-100 hover:bg-white/[0.06] hover:text-zinc-300 transition-opacity"
      >
        <Plus className="size-3.5" />
      </button>

      {/* Leading marker for todo / bullet / numbered */}
      {block.type === 'todo' && (
        <button
          type="button"
          role="checkbox"
          aria-checked={Boolean(block.checked)}
          aria-label={block.checked ? 'Mark item incomplete' : 'Mark item complete'}
          onClick={() => onToggleTodo(block.id)}
          className={cn(
            'mt-[5px] grid size-4 shrink-0 place-items-center rounded-[5px] border transition-colors cursor-pointer',
            block.checked
              ? 'border-blue-400 bg-blue-500 text-white'
              : 'border-white/25 bg-transparent hover:border-blue-400/70'
          )}
        >
          {block.checked && (
            <motion.span
              initial={reduceMotion ? false : { scale: 0.5, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 520, damping: 28 }}
            >
              <Check className="size-3 stroke-[2.75]" />
            </motion.span>
          )}
        </button>
      )}

      {block.type === 'bullet' && (
        <span aria-hidden className="mt-[9px] ml-0.5 size-1.5 shrink-0 rounded-full bg-blue-400/80" />
      )}

      {block.type === 'numbered' && (
        <span
          aria-hidden
          className="mt-[2px] min-w-[1.25rem] shrink-0 text-right font-mono text-xs text-zinc-500 select-none"
        >
          {numberedIndex}.
        </span>
      )}

      <textarea
        ref={setRef}
        value={block.text}
        rows={1}
        placeholder={placeholder}
        onFocus={() => onFocusBlock(block.id)}
        onChange={e => {
          autoResizeTextarea(e.currentTarget)
          onChangeText(block.id, e.currentTarget.value, e.currentTarget.selectionStart ?? 0)
        }}
        onKeyDown={e => onKeyDown(e, block, index)}
        onPaste={e => onPasteBlock(e, block, index)}
        className={cn(
          'block flex-1 min-w-0 w-full max-w-full resize-none overflow-hidden bg-transparent outline-none placeholder:text-zinc-600 break-words [overflow-wrap:anywhere]',
          textStyle,
          block.type === 'todo' && block.checked && 'text-zinc-500 line-through'
        )}
      />
    </div>
  )
})

export interface RichBlockEditorProps {
  value: string
  onChange: (markdown: string) => void
  editorKey: string
  focusMode?: boolean
  compact?: boolean
  className?: string
  onRequestFocusTitle?: () => void
}

export function RichBlockEditor(props: RichBlockEditorProps) {
  return <RichBlockEditorInner key={props.editorKey} {...props} />
}

function RichBlockEditorInner({
  value,
  onChange,
  focusMode = false,
  compact = false,
  className,
  onRequestFocusTitle,
}: RichBlockEditorProps) {
  const reduceMotion = useReducedMotion() ?? false
  const [blocks, setBlocks] = useState<EditorBlock[]>(() => parseMarkdownBlocks(value))
  const [activeBlockId, setActiveBlockId] = useState<string | null>(() => blocks[0]?.id ?? null)
  const [previewMode, setPreviewMode] = useState(false)
  const [slashMenu, setSlashMenu] = useState<{
    blockId: string
    query: string
    selectedIndex: number
  } | null>(null)

  const inputRefs = useRef<Map<string, HTMLTextAreaElement>>(new Map())
  const lastSerializedRef = useRef<string>(value)
  const pendingFocusRef = useRef<{ blockId: string; caret?: number } | null>(null)

  const numberedIndices = useMemo(() => {
    const indices: number[] = []
    let count = 0
    for (const b of blocks) {
      if (b.type === 'numbered') {
        count += 1
        indices.push(count)
      } else {
        count = 0
        indices.push(0)
      }
    }
    return indices
  }, [blocks])

  const emitChange = useCallback(
    (nextBlocks: EditorBlock[]) => {
      const serialized = serializeMarkdownBlocks(nextBlocks)
      if (serialized !== lastSerializedRef.current) {
        lastSerializedRef.current = serialized
        onChange(serialized)
      }
    },
    [onChange]
  )

  const updateBlocks = useCallback(
    (updater: (prev: EditorBlock[]) => EditorBlock[]) => {
      setBlocks(prev => {
        const next = updater(prev)
        const safeNext = next.length > 0 ? next : [createEmptyBlock('paragraph', '')]
        emitChange(safeNext)
        return safeNext
      })
    },
    [emitChange]
  )

  useEffect(() => {
    const pending = pendingFocusRef.current
    if (!pending) return
    const el = inputRefs.current.get(pending.blockId)
    if (el) {
      pendingFocusRef.current = null
      el.focus()
      if (pending.caret !== undefined) {
        const pos = Math.min(pending.caret, el.value.length)
        el.setSelectionRange(pos, pos)
      }
    }
  })

  const registerInputRef = useCallback((blockId: string, el: HTMLTextAreaElement | null) => {
    if (el) {
      inputRefs.current.set(blockId, el)
    } else {
      inputRefs.current.delete(blockId)
    }
  }, [])

  const filteredCommands = useMemo(() => {
    if (!slashMenu) return []
    const q = slashMenu.query.trim().toLowerCase()
    if (!q) return SLASH_COMMANDS
    return SLASH_COMMANDS.filter(
      cmd =>
        cmd.label.toLowerCase().includes(q) ||
        cmd.description.toLowerCase().includes(q) ||
        cmd.type.toLowerCase().includes(q)
    )
  }, [slashMenu])

  const applySlashCommand = useCallback(
    (blockId: string, cmdType: BlockType) => {
      setSlashMenu(null)
      if (cmdType === 'divider') {
        const nextParagraph = createEmptyBlock('paragraph', '')
        updateBlocks(prev => {
          const idx = prev.findIndex(b => b.id === blockId)
          if (idx === -1) return prev
          const copy = [...prev]
          copy[idx] = { id: blockId, type: 'divider', text: '' }
          copy.splice(idx + 1, 0, nextParagraph)
          return copy
        })
        pendingFocusRef.current = { blockId: nextParagraph.id, caret: 0 }
        setActiveBlockId(nextParagraph.id)
        return
      }

      updateBlocks(prev =>
        prev.map(b => {
          if (b.id !== blockId) return b
          const cleaned = b.text.startsWith('/') ? '' : b.text
          return {
            ...b,
            type: cmdType,
            text: cleaned,
            checked: cmdType === 'todo' ? Boolean(b.checked) : undefined,
            language: cmdType === 'code' ? b.language || 'ts' : undefined,
          }
        })
      )
      pendingFocusRef.current = { blockId, caret: 0 }
      setActiveBlockId(blockId)
    },
    [updateBlocks]
  )

  const handleChangeText = useCallback(
    (blockId: string, rawValue: string, cursorPos: number) => {
      // Live Markdown shortcuts on non-code blocks
      const currentBlock = blocks.find(b => b.id === blockId)
      if (currentBlock && currentBlock.type !== 'code') {
        const shortcutRules: Array<{ regex: RegExp; type: BlockType; checked?: boolean; lang?: string }> = [
          { regex: /^### $/, type: 'h3' },
          { regex: /^## $/, type: 'h2' },
          { regex: /^# $/, type: 'h1' },
          { regex: /^- \[x\] $/i, type: 'todo', checked: true },
          { regex: /^(- \[ \]|\[\]) $/, type: 'todo', checked: false },
          { regex: /^[-*] $/, type: 'bullet' },
          { regex: /^1\. $/, type: 'numbered' },
          { regex: /^> $/, type: 'quote' },
        ]

        for (const rule of shortcutRules) {
          if (rule.regex.test(rawValue)) {
            setSlashMenu(null)
            updateBlocks(prev =>
              prev.map(b =>
                b.id === blockId
                  ? {
                      ...b,
                      type: rule.type,
                      text: '',
                      checked: rule.type === 'todo' ? Boolean(rule.checked) : undefined,
                    }
                  : b
              )
            )
            pendingFocusRef.current = { blockId, caret: 0 }
            return
          }
        }

        if (/^---$/.test(rawValue.trim())) {
          applySlashCommand(blockId, 'divider')
          return
        }

        const codeShortcut = rawValue.match(/^```([a-zA-Z0-9_-]*)$/)
        if (codeShortcut && rawValue.length >= 3 && cursorPos === rawValue.length) {
          const lang = codeShortcut[1] || 'ts'
          setSlashMenu(null)
          updateBlocks(prev =>
            prev.map(b => (b.id === blockId ? { ...b, type: 'code', text: '', language: lang } : b))
          )
          pendingFocusRef.current = { blockId, caret: 0 }
          return
        }

        // Slash command detection: "/" at start of block
        if (rawValue.startsWith('/') && !rawValue.includes('\n') && rawValue.length <= 20) {
          setSlashMenu({
            blockId,
            query: rawValue.slice(1),
            selectedIndex: 0,
          })
        } else if (slashMenu?.blockId === blockId) {
          setSlashMenu(null)
        }
      }

      updateBlocks(prev => prev.map(b => (b.id === blockId ? { ...b, text: rawValue } : b)))
    },
    [applySlashCommand, blocks, slashMenu, updateBlocks]
  )

  const handleToggleTodo = useCallback(
    (blockId: string) => {
      updateBlocks(prev =>
        prev.map(b => (b.id === blockId ? { ...b, checked: !b.checked } : b))
      )
    },
    [updateBlocks]
  )

  const handleChangeLanguage = useCallback(
    (blockId: string, language: string) => {
      updateBlocks(prev =>
        prev.map(b => (b.id === blockId ? { ...b, language } : b))
      )
    },
    [updateBlocks]
  )

  const handleDeleteBlock = useCallback(
    (blockId: string) => {
      updateBlocks(prev => {
        if (prev.length <= 1) {
          return [createEmptyBlock('paragraph', '')]
        }
        const idx = prev.findIndex(b => b.id === blockId)
        const next = prev.filter(b => b.id !== blockId)
        const focusTarget = next[Math.max(0, idx - 1)]
        if (focusTarget) {
          pendingFocusRef.current = { blockId: focusTarget.id, caret: focusTarget.text.length }
          setActiveBlockId(focusTarget.id)
        }
        return next
      })
    },
    [updateBlocks]
  )

  const handleOpenSlashAtBlock = useCallback((blockId: string) => {
    setActiveBlockId(blockId)
    setSlashMenu({ blockId, query: '', selectedIndex: 0 })
    const el = inputRefs.current.get(blockId)
    el?.focus()
  }, [])

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>, block: EditorBlock, index: number) => {
      // Handle slash menu navigation first
      if (slashMenu && slashMenu.blockId === block.id) {
        if (e.key === 'ArrowDown') {
          e.preventDefault()
          if (filteredCommands.length > 0) {
            setSlashMenu(prev =>
              prev ? { ...prev, selectedIndex: (prev.selectedIndex + 1) % filteredCommands.length } : null
            )
          }
          return
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault()
          if (filteredCommands.length > 0) {
            setSlashMenu(prev =>
              prev
                ? {
                    ...prev,
                    selectedIndex: (prev.selectedIndex - 1 + filteredCommands.length) % filteredCommands.length,
                  }
                : null
            )
          }
          return
        }
        if (e.key === 'Enter' || e.key === 'Tab') {
          if (filteredCommands.length > 0) {
            e.preventDefault()
            const chosen = filteredCommands[slashMenu.selectedIndex] ?? filteredCommands[0]
            applySlashCommand(block.id, chosen.type)
            return
          }
        }
        if (e.key === 'Escape') {
          e.preventDefault()
          e.stopPropagation()
          setSlashMenu(null)
          return
        }
      }

      const el = e.currentTarget
      const selStart = el.selectionStart ?? 0
      const selEnd = el.selectionEnd ?? 0

      // Inline formatting shortcuts (Cmd/Ctrl + B / I / E)
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey) {
        const lower = e.key.toLowerCase()
        if (lower === 'b' || lower === 'i' || lower === 'e') {
          if (block.type !== 'code') {
            e.preventDefault()
            const marker = lower === 'b' ? '**' : lower === 'i' ? '*' : '`'
            const selected = block.text.slice(selStart, selEnd)
            const before = block.text.slice(0, selStart)
            const after = block.text.slice(selEnd)
            const replacement = selected ? `${marker}${selected}${marker}` : `${marker}${marker}`
            const nextText = `${before}${replacement}${after}`
            const nextCaret = selected
              ? selStart + replacement.length
              : selStart + marker.length
            updateBlocks(prev => prev.map(b => (b.id === block.id ? { ...b, text: nextText } : b)))
            pendingFocusRef.current = { blockId: block.id, caret: nextCaret }
            return
          }
        }
      }

      // Code block Tab + Cmd/Ctrl+Enter exit
      if (block.type === 'code') {
        if (e.key === 'Tab') {
          e.preventDefault()
          const before = block.text.slice(0, selStart)
          const after = block.text.slice(selEnd)
          const nextText = `${before}  ${after}`
          updateBlocks(prev => prev.map(b => (b.id === block.id ? { ...b, text: nextText } : b)))
          pendingFocusRef.current = { blockId: block.id, caret: selStart + 2 }
          return
        }
        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey || e.shiftKey)) {
          e.preventDefault()
          const newBlock = createEmptyBlock('paragraph', '')
          updateBlocks(prev => {
            const copy = [...prev]
            copy.splice(index + 1, 0, newBlock)
            return copy
          })
          pendingFocusRef.current = { blockId: newBlock.id, caret: 0 }
          setActiveBlockId(newBlock.id)
          return
        }
        return
      }

      // Enter key in non-code blocks
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault()

        // Exit empty list/quote back to paragraph
        if (
          (block.type === 'todo' || block.type === 'bullet' || block.type === 'numbered' || block.type === 'quote') &&
          block.text.trim() === ''
        ) {
          updateBlocks(prev =>
            prev.map(b => (b.id === block.id ? { ...b, type: 'paragraph', checked: undefined } : b))
          )
          pendingFocusRef.current = { blockId: block.id, caret: 0 }
          return
        }

        const before = block.text.slice(0, selStart)
        const after = block.text.slice(selEnd)
        const nextType: BlockType =
          block.type === 'todo' || block.type === 'bullet' || block.type === 'numbered'
            ? block.type
            : 'paragraph'
        const nextBlock = createEmptyBlock(nextType, after)

        updateBlocks(prev => {
          const copy = [...prev]
          copy[index] = { ...copy[index], text: before }
          copy.splice(index + 1, 0, nextBlock)
          return copy
        })
        pendingFocusRef.current = { blockId: nextBlock.id, caret: 0 }
        setActiveBlockId(nextBlock.id)
        return
      }

      // Backspace at start of block
      if (e.key === 'Backspace' && selStart === 0 && selEnd === 0) {
        if (block.type !== 'paragraph') {
          e.preventDefault()
          updateBlocks(prev =>
            prev.map(b => (b.id === block.id ? { ...b, type: 'paragraph', checked: undefined } : b))
          )
          pendingFocusRef.current = { blockId: block.id, caret: 0 }
          return
        }
        if (index > 0) {
          e.preventDefault()
          const prevBlock = blocks[index - 1]
          if (prevBlock.type === 'divider') {
            updateBlocks(prev => prev.filter(b => b.id !== prevBlock.id))
            return
          }
          if (prevBlock.type === 'code' && block.text === '') {
            updateBlocks(prev => prev.filter(b => b.id !== block.id))
            pendingFocusRef.current = { blockId: prevBlock.id, caret: prevBlock.text.length }
            setActiveBlockId(prevBlock.id)
            return
          }
          const mergeCaret = prevBlock.text.length
          updateBlocks(prev => {
            const copy = [...prev]
            copy[index - 1] = { ...prevBlock, text: `${prevBlock.text}${block.text}` }
            copy.splice(index, 1)
            return copy
          })
          pendingFocusRef.current = { blockId: prevBlock.id, caret: mergeCaret }
          setActiveBlockId(prevBlock.id)
          return
        }
      }

      // ArrowUp / ArrowDown navigation between blocks
      if (e.key === 'ArrowUp' && selStart === 0 && selEnd === 0) {
        if (index === 0) {
          onRequestFocusTitle?.()
          return
        }
        for (let j = index - 1; j >= 0; j--) {
          if (blocks[j].type !== 'divider') {
            e.preventDefault()
            const target = blocks[j]
            pendingFocusRef.current = { blockId: target.id, caret: target.text.length }
            setActiveBlockId(target.id)
            return
          }
        }
      }

      if (e.key === 'ArrowDown' && selStart === block.text.length && selEnd === block.text.length) {
        for (let j = index + 1; j < blocks.length; j++) {
          if (blocks[j].type !== 'divider') {
            e.preventDefault()
            const target = blocks[j]
            pendingFocusRef.current = { blockId: target.id, caret: 0 }
            setActiveBlockId(target.id)
            return
          }
        }
      }
    },
    [applySlashCommand, blocks, filteredCommands, onRequestFocusTitle, slashMenu, updateBlocks]
  )

  const handlePasteBlock = useCallback(
    (e: React.ClipboardEvent<HTMLTextAreaElement>, block: EditorBlock, index: number) => {
      if (block.type === 'code') return
      const pasted = e.clipboardData.getData('text/plain')
      if (!pasted || !pasted.includes('\n')) return

      e.preventDefault()
      const parsedBlocks = parseMarkdownBlocks(pasted)
      if (parsedBlocks.length === 0) return

      const el = e.currentTarget
      const selStart = el.selectionStart ?? 0
      const selEnd = el.selectionEnd ?? 0
      const before = block.text.slice(0, selStart)
      const after = block.text.slice(selEnd)

      updateBlocks(prev => {
        const copy = [...prev]
        if (block.text.trim() === '' && parsedBlocks.length > 0) {
          copy.splice(index, 1, ...parsedBlocks)
        } else {
          const first = parsedBlocks[0]
          if (first.type === 'paragraph') {
            copy[index] = { ...block, text: `${before}${first.text}` }
            const rest = parsedBlocks.slice(1)
            if (after) {
              rest.push(createEmptyBlock('paragraph', after))
            }
            copy.splice(index + 1, 0, ...rest)
          } else {
            copy[index] = { ...block, text: before }
            const rest = [...parsedBlocks]
            if (after) rest.push(createEmptyBlock('paragraph', after))
            copy.splice(index + 1, 0, ...rest)
          }
        }
        return copy
      })

      const lastInserted = parsedBlocks[parsedBlocks.length - 1]
      if (lastInserted && lastInserted.type !== 'divider') {
        pendingFocusRef.current = { blockId: lastInserted.id, caret: lastInserted.text.length }
        setActiveBlockId(lastInserted.id)
      }
    },
    [updateBlocks]
  )

  const applyToolbarBlockType = useCallback(
    (targetType: BlockType) => {
      setPreviewMode(false)
      const targetId = activeBlockId ?? blocks[0]?.id
      if (!targetId) return

      if (targetType === 'divider') {
        const nextPara = createEmptyBlock('paragraph', '')
        updateBlocks(prev => {
          const idx = prev.findIndex(b => b.id === targetId)
          if (idx === -1) return prev
          const copy = [...prev]
          copy.splice(idx + 1, 0, createEmptyBlock('divider', ''), nextPara)
          return copy
        })
        pendingFocusRef.current = { blockId: nextPara.id, caret: 0 }
        setActiveBlockId(nextPara.id)
        return
      }

      updateBlocks(prev =>
        prev.map(b => {
          if (b.id !== targetId) return b
          const toggledType = b.type === targetType ? 'paragraph' : targetType
          return {
            ...b,
            type: toggledType,
            checked: toggledType === 'todo' ? Boolean(b.checked) : undefined,
            language: toggledType === 'code' ? b.language || 'ts' : undefined,
          }
        })
      )
      pendingFocusRef.current = { blockId: targetId }
    },
    [activeBlockId, blocks, updateBlocks]
  )

  const applyInlineWrap = useCallback(
    (marker: '**' | '*' | '`') => {
      setPreviewMode(false)
      const targetId = activeBlockId ?? blocks[0]?.id
      if (!targetId) return
      const el = inputRefs.current.get(targetId)
      const block = blocks.find(b => b.id === targetId)
      if (!block || block.type === 'code') return

      const selStart = el?.selectionStart ?? block.text.length
      const selEnd = el?.selectionEnd ?? block.text.length
      const selected = block.text.slice(selStart, selEnd)
      const before = block.text.slice(0, selStart)
      const after = block.text.slice(selEnd)
      const wrapped = selected ? `${marker}${selected}${marker}` : `${marker}text${marker}`
      const nextText = `${before}${wrapped}${after}`

      updateBlocks(prev => prev.map(b => (b.id === targetId ? { ...b, text: nextText } : b)))
      pendingFocusRef.current = {
        blockId: targetId,
        caret: selected ? selStart + wrapped.length : selStart + marker.length + 4,
      }
    },
    [activeBlockId, blocks, updateBlocks]
  )

  const activeBlockType = blocks.find(b => b.id === activeBlockId)?.type ?? 'paragraph'

  const toolbarButtons: Array<{ label: string; type: BlockType; icon: LucideIcon }> = [
    { label: 'Heading 1', type: 'h1', icon: Heading1 },
    { label: 'Heading 2', type: 'h2', icon: Heading2 },
    { label: 'Heading 3', type: 'h3', icon: Heading3 },
    { label: 'Checklist', type: 'todo', icon: CheckSquare },
    { label: 'Bullet List', type: 'bullet', icon: List },
    { label: 'Numbered List', type: 'numbered', icon: ListOrdered },
    { label: 'Code Block', type: 'code', icon: Code2 },
    { label: 'Quote', type: 'quote', icon: Quote },
    { label: 'Divider', type: 'divider', icon: Minus },
  ]

  return (
    <div className={cn('relative flex min-w-0 w-full max-w-full flex-col', className)}>
      {/* Compact Editor Formatting Bar */}
      <div
        className={cn(
          'flex min-w-0 flex-wrap items-center justify-between gap-1.5 rounded-xl border border-white/[0.08] bg-[#0d0d10] px-2 py-1.5',
          focusMode && 'opacity-80 hover:opacity-100 transition-opacity'
        )}
      >
        <div className="flex min-w-0 flex-wrap items-center gap-0.5">
          {toolbarButtons.map(btn => {
            const Icon = btn.icon
            const isBtnActive = !previewMode && activeBlockType === btn.type
            return (
              <button
                key={btn.type}
                type="button"
                title={btn.label}
                aria-label={btn.label}
                aria-pressed={isBtnActive}
                onClick={() => applyToolbarBlockType(btn.type)}
                className={cn(
                  'inline-flex size-7 items-center justify-center rounded-lg text-xs transition-colors cursor-pointer',
                  isBtnActive
                    ? 'bg-blue-500/20 text-blue-300 border border-blue-400/25'
                    : 'text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100'
                )}
              >
                <Icon className="size-3.5" />
              </button>
            )
          })}

          <span aria-hidden className="mx-1 h-4 w-px bg-white/10" />

          <button
            type="button"
            title="Bold (Cmd/Ctrl+B)"
            aria-label="Bold"
            onClick={() => applyInlineWrap('**')}
            className="inline-flex size-7 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100 transition-colors cursor-pointer"
          >
            <Bold className="size-3.5" />
          </button>
          <button
            type="button"
            title="Italic (Cmd/Ctrl+I)"
            aria-label="Italic"
            onClick={() => applyInlineWrap('*')}
            className="inline-flex size-7 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100 transition-colors cursor-pointer"
          >
            <Italic className="size-3.5" />
          </button>
          <button
            type="button"
            title="Inline Code (Cmd/Ctrl+E)"
            aria-label="Inline Code"
            onClick={() => applyInlineWrap('`')}
            className="inline-flex size-7 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100 transition-colors cursor-pointer"
          >
            <Slash className="size-3.5" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            setSlashMenu(null)
            setPreviewMode(p => !p)
          }}
          className={cn(
            'inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-medium transition-colors cursor-pointer',
            previewMode
              ? 'border-blue-400/30 bg-blue-500/15 text-blue-300'
              : 'border-white/10 bg-white/[0.03] text-zinc-300 hover:bg-white/[0.07]'
          )}
        >
          {previewMode ? <Pencil className="size-3" /> : <Eye className="size-3" />}
          <span>{previewMode ? 'Edit' : 'Preview'}</span>
        </button>
      </div>

      {/* Block Canvas or Rich Preview */}
      {previewMode ? (
        <div
          className={cn(
            'mt-3 min-w-0 w-full max-w-full space-y-2.5 rounded-xl border border-white/[0.07] bg-[#0b0b0e]/60 p-4',
            compact ? 'min-h-[160px]' : 'min-h-[260px]'
          )}
        >
          {blocks.every(b => !b.text.trim() && b.type !== 'divider') ? (
            <p className="text-sm text-zinc-500 italic">Nothing written yet.</p>
          ) : (
            blocks.map((block, index) => {
              if (block.type === 'divider') {
                return <hr key={block.id} className="my-3 border-white/10" />
              }
              if (block.type === 'code') {
                return (
                  <div
                    key={block.id}
                    className="min-w-0 w-full max-w-full overflow-hidden rounded-xl border border-white/10 bg-[#09090c]"
                  >
                    <div className="border-b border-white/[0.07] px-3 py-1 font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                      {block.language || 'code'}
                    </div>
                    <pre className="overflow-x-auto p-3 font-mono text-[13px] leading-6 text-zinc-200">
                      <code>{block.text}</code>
                    </pre>
                  </div>
                )
              }
              if (block.type === 'h1') {
                return (
                  <h1 key={block.id} className="text-xl sm:text-2xl font-semibold tracking-tight text-zinc-50 break-words [overflow-wrap:anywhere]">
                    {renderInlineMarkdown(block.text)}
                  </h1>
                )
              }
              if (block.type === 'h2') {
                return (
                  <h2 key={block.id} className="text-lg sm:text-xl font-semibold tracking-tight text-zinc-100 break-words [overflow-wrap:anywhere]">
                    {renderInlineMarkdown(block.text)}
                  </h2>
                )
              }
              if (block.type === 'h3') {
                return (
                  <h3 key={block.id} className="text-base font-semibold text-zinc-100 break-words [overflow-wrap:anywhere]">
                    {renderInlineMarkdown(block.text)}
                  </h3>
                )
              }
              if (block.type === 'quote') {
                return (
                  <blockquote key={block.id} className="border-l-2 border-blue-400/50 bg-blue-500/[0.04] pl-3 py-1 text-sm italic text-zinc-300 break-words [overflow-wrap:anywhere]">
                    {renderInlineMarkdown(block.text)}
                  </blockquote>
                )
              }
              if (block.type === 'todo') {
                return (
                  <div key={block.id} className="flex min-w-0 items-start gap-2.5 text-sm">
                    <button
                      type="button"
                      onClick={() => handleToggleTodo(block.id)}
                      className={cn(
                        'mt-0.5 grid size-4 shrink-0 place-items-center rounded-[5px] border transition-colors cursor-pointer',
                        block.checked
                          ? 'border-blue-400 bg-blue-500 text-white'
                          : 'border-white/25 hover:border-blue-400/70'
                      )}
                    >
                      {block.checked && <Check className="size-3 stroke-[2.75]" />}
                    </button>
                    <span className={cn('min-w-0 flex-1 break-words [overflow-wrap:anywhere]', block.checked ? 'text-zinc-500 line-through' : 'text-zinc-200')}>
                      {renderInlineMarkdown(block.text)}
                    </span>
                  </div>
                )
              }
              if (block.type === 'bullet') {
                return (
                  <div key={block.id} className="flex min-w-0 items-start gap-2.5 text-sm text-zinc-200">
                    <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-blue-400/80" />
                    <span className="min-w-0 flex-1 break-words [overflow-wrap:anywhere]">
                      {renderInlineMarkdown(block.text)}
                    </span>
                  </div>
                )
              }
              if (block.type === 'numbered') {
                return (
                  <div key={block.id} className="flex min-w-0 items-start gap-2.5 text-sm text-zinc-200">
                    <span className="min-w-[1.25rem] shrink-0 text-right font-mono text-xs text-zinc-500 pt-0.5">
                      {numberedIndices[index]}.
                    </span>
                    <span className="min-w-0 flex-1 break-words [overflow-wrap:anywhere]">
                      {renderInlineMarkdown(block.text)}
                    </span>
                  </div>
                )
              }
              return (
                <p key={block.id} className="text-sm leading-relaxed text-zinc-200 break-words [overflow-wrap:anywhere]">
                  {renderInlineMarkdown(block.text)}
                </p>
              )
            })
          )}
        </div>
      ) : (
        <div
          className={cn(
            'relative mt-3 min-w-0 w-full max-w-full space-y-1.5',
            compact ? 'min-h-[160px]' : 'min-h-[260px]'
          )}
          onClick={e => {
            if (e.target === e.currentTarget && blocks.length > 0) {
              const last = blocks[blocks.length - 1]
              if (last.type === 'divider') {
                const para = createEmptyBlock('paragraph', '')
                updateBlocks(prev => [...prev, para])
                pendingFocusRef.current = { blockId: para.id, caret: 0 }
                setActiveBlockId(para.id)
              } else {
                const el = inputRefs.current.get(last.id)
                el?.focus()
                setActiveBlockId(last.id)
              }
            }
          }}
        >
          {blocks.map((block, index) => {
            const isSlashForBlock = slashMenu?.blockId === block.id

            return (
              <div key={block.id} className="relative min-w-0 w-full max-w-full">
                <BlockRow
                  block={block}
                  index={index}
                  numberedIndex={numberedIndices[index]}
                  isActive={activeBlockId === block.id}
                  reduceMotion={reduceMotion}
                  registerInputRef={registerInputRef}
                  onFocusBlock={id => setActiveBlockId(id)}
                  onChangeText={handleChangeText}
                  onToggleTodo={handleToggleTodo}
                  onChangeLanguage={handleChangeLanguage}
                  onKeyDown={handleKeyDown}
                  onPasteBlock={handlePasteBlock}
                  onDeleteBlock={handleDeleteBlock}
                  onOpenSlashAtBlock={handleOpenSlashAtBlock}
                />

                {isSlashForBlock && (
                  <div
                    role="listbox"
                    aria-label="Slash commands"
                    className="mt-1.5 z-30 w-full max-w-[300px] rounded-xl border border-white/15 bg-[#141418] p-1.5 shadow-2xl"
                  >
                    <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                      Insert block {slashMenu.query ? `· "${slashMenu.query}"` : ''}
                    </div>
                    {filteredCommands.length === 0 ? (
                      <div className="px-2.5 py-2 text-xs text-zinc-500">No matching blocks</div>
                    ) : (
                      <div className="max-h-56 overflow-y-auto space-y-0.5">
                        {filteredCommands.map((cmd, cmdIdx) => {
                          const Icon = cmd.icon
                          const selected = cmdIdx === slashMenu.selectedIndex
                          return (
                            <button
                              key={cmd.type}
                              type="button"
                              role="option"
                              aria-selected={selected}
                              onMouseDown={e => {
                                e.preventDefault()
                                applySlashCommand(block.id, cmd.type)
                              }}
                              className={cn(
                                'flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors cursor-pointer',
                                selected
                                  ? 'bg-blue-500/20 text-white'
                                  : 'text-zinc-300 hover:bg-white/[0.06]'
                              )}
                            >
                              <div className="grid size-7 shrink-0 place-items-center rounded-md border border-white/10 bg-[#0d0d10] text-blue-300">
                                <Icon className="size-3.5" />
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="text-xs font-medium leading-tight">{cmd.label}</div>
                                <div className="truncate text-[11px] text-zinc-500">{cmd.description}</div>
                              </div>
                              <span className="shrink-0 font-mono text-[10px] text-zinc-500">{cmd.shortcut}</span>
                            </button>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
