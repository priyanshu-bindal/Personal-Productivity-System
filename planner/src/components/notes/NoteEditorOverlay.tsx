'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  Check,
  CloudAlert,
  Copy,
  EyeOff,
  Focus,
  Folder,
  Loader2,
  Pin,
  Plus,
  Star,
  Tag,
  Trash2,
  X,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { createNote, deleteNote, updateNote } from '@/lib/actions'
import { useToast } from '@/components/ui/toast-provider'
import { RichBlockEditor } from './RichBlockEditor'
import {
  formatRelativeNoteTime,
  normalizeTags,
  summarizeNoteContent,
  type NoteRecord,
  type NoteSkillSummary,
} from '@/lib/notes-types'

export interface EditorSession {
  key: string
  mode: 'create' | 'edit'
  layoutId: string
  openedAt: number
  note?: NoteRecord
  initialTitle?: string
  initialContent?: string
  initialTags?: string[]
  initialFolder?: string | null
  initialSkillId?: string | null
}

interface NoteEditorOverlayProps {
  session: EditorSession | null
  skills: NoteSkillSummary[]
  availableFolders: string[]
  isMobile: boolean
  onClose: () => void
  onNoteCreated: (note: NoteRecord) => void
  onNoteUpdated: (note: NoteRecord) => void
  onNoteDeleted: (noteId: string) => void
  onAddFolder: (folderName: string) => void
}

type SaveStatus = 'idle' | 'unsaved' | 'saving' | 'saved' | 'error'

const OPEN_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1]
const CLOSE_EASE: [number, number, number, number] = [0.42, 0, 0.58, 1]

export function NoteEditorOverlay({
  session,
  skills,
  availableFolders,
  isMobile,
  onClose,
  onNoteCreated,
  onNoteUpdated,
  onNoteDeleted,
  onAddFolder,
}: NoteEditorOverlayProps) {
  const reduceMotion = useReducedMotion() ?? false
  const requestCloseRef = useRef<(() => void) | null>(null)

  return (
    <>
      <AnimatePresence>
        {session && (
          <motion.div
            key="note-editor-backdrop"
            aria-hidden
            initial={reduceMotion ? { opacity: 1 } : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0 }}
            transition={
              reduceMotion
                ? { duration: 0.08 }
                : { duration: 0.24, ease: CLOSE_EASE }
            }
            onClick={() => (requestCloseRef.current ? requestCloseRef.current() : onClose())}
            className={cn(
              'fixed inset-0 z-[70] bg-black/70',
              !reduceMotion && 'backdrop-blur-[3px]'
            )}
          />
        )}
      </AnimatePresence>

      {session && (
        <NoteEditorSurface
          key={session.key}
          session={session}
          skills={skills}
          availableFolders={availableFolders}
          isMobile={isMobile}
          onClose={onClose}
          onNoteCreated={onNoteCreated}
          onNoteUpdated={onNoteUpdated}
          onNoteDeleted={onNoteDeleted}
          onAddFolder={onAddFolder}
          registerCloseHandler={fn => {
            requestCloseRef.current = fn
          }}
        />
      )}
    </>
  )
}

function NoteEditorSurface({
  session,
  skills,
  availableFolders,
  isMobile,
  onClose,
  onNoteCreated,
  onNoteUpdated,
  onNoteDeleted,
  onAddFolder,
  registerCloseHandler,
}: Omit<NoteEditorOverlayProps, 'session'> & {
  session: EditorSession
  registerCloseHandler: (fn: (() => void) | null) => void
}) {
  const reduceMotion = useReducedMotion() ?? false
  const { success, error: showError } = useToast()

  const initialNote = session.note
  const initialNoteCreatedAt = initialNote?.created_at
  const initialNoteSortOrder = initialNote?.sortOrder ?? null
  const draftStorageKey = `focusflow:note-draft:${initialNote?.id ?? session.key}`

  const initialDraft = useMemo(() => {
    if (typeof window === 'undefined') return null
    try {
      const raw = sessionStorage.getItem(draftStorageKey)
      if (!raw) return null
      const parsed = JSON.parse(raw) as {
        title?: string
        content?: string
        tagsInput?: string
        folder?: string | null
        skillId?: string
        savedAt?: number
      }
      if (parsed && typeof parsed.savedAt === 'number' && session.openedAt - parsed.savedAt < 1000 * 60 * 30) {
        return parsed
      }
    } catch {
      // Ignore storage errors
    }
    return null
  }, [draftStorageKey, session.openedAt])

  const [persistedId, setPersistedId] = useState<string | null>(initialNote?.id ?? null)
  const [title, setTitle] = useState<string>(
    () => (typeof initialDraft?.title === 'string' ? initialDraft.title : initialNote?.title ?? session.initialTitle ?? '')
  )
  const [content, setContent] = useState<string>(
    () => (typeof initialDraft?.content === 'string' ? initialDraft.content : initialNote?.content ?? session.initialContent ?? '')
  )
  const [tagsInput, setTagsInput] = useState<string>(
    () =>
      typeof initialDraft?.tagsInput === 'string'
        ? initialDraft.tagsInput
        : (initialNote?.tags ?? session.initialTags ?? []).join(', ')
  )
  const [folder, setFolder] = useState<string | null>(
    () => (initialDraft?.folder !== undefined ? initialDraft.folder : initialNote?.folder ?? session.initialFolder ?? null)
  )
  const [skillId, setSkillId] = useState<string>(
    () => (typeof initialDraft?.skillId === 'string' ? initialDraft.skillId : initialNote?.skillId ?? session.initialSkillId ?? 'none')
  )
  const [isPinned, setIsPinned] = useState<boolean>(() => Boolean(initialNote?.isPinned))
  const [isFavorite, setIsFavorite] = useState<boolean>(() => Boolean(initialNote?.isFavorite))
  const [updatedAt, setUpdatedAt] = useState<string>(
    () => initialNote?.updated_at ?? initialNote?.created_at ?? new Date().toISOString()
  )

  const [focusMode, setFocusMode] = useState(false)
  const [saveStatus, setSaveStatus] = useState<SaveStatus>(() => (initialDraft ? 'unsaved' : 'idle'))
  const [newFolderInput, setNewFolderInput] = useState('')
  const [showNewFolderInput, setShowNewFolderInput] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [copiedMarkdown, setCopiedMarkdown] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)

  const titleInputRef = useRef<HTMLInputElement | null>(null)
  const dirtyRef = useRef(Boolean(initialDraft))
  const savingPromiseRef = useRef<Promise<void> | null>(null)
  const mountedRef = useRef(true)

  const latestRef = useRef({
    persistedId,
    title,
    content,
    tagsInput,
    folder,
    skillId,
    isPinned,
    isFavorite,
  })

  useEffect(() => {
    latestRef.current = {
      persistedId,
      title,
      content,
      tagsInput,
      folder,
      skillId,
      isPinned,
      isFavorite,
    }
  }, [persistedId, title, content, tagsInput, folder, skillId, isPinned, isFavorite])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  // Lock background scroll cleanly while overlay is open
  useEffect(() => {
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prevOverflow
    }
  }, [])

  // Focus title on new note open
  useEffect(() => {
    if (session.mode === 'create') {
      const timer = setTimeout(() => {
        titleInputRef.current?.focus()
        const len = titleInputRef.current?.value.length ?? 0
        titleInputRef.current?.setSelectionRange(len, len)
      }, 60)
      return () => clearTimeout(timer)
    }
  }, [session.mode])

  const persistDraftLocally = useCallback(() => {
    try {
      const cur = latestRef.current
      sessionStorage.setItem(
        draftStorageKey,
        JSON.stringify({
          title: cur.title,
          content: cur.content,
          tagsInput: cur.tagsInput,
          folder: cur.folder,
          skillId: cur.skillId,
          savedAt: Date.now(),
        })
      )
    } catch {
      // Ignore quota errors
    }
  }, [draftStorageKey])

  const clearLocalDraft = useCallback(() => {
    try {
      sessionStorage.removeItem(draftStorageKey)
    } catch {
      // Ignore
    }
  }, [draftStorageKey])

  const saveNow = useCallback(async () => {
    const cur = latestRef.current
    const hasContent = Boolean(cur.title.trim() || cur.content.trim())
    if (!hasContent) return

    if (savingPromiseRef.current) {
      await savingPromiseRef.current
      if (!dirtyRef.current) return
    }

    const run = (async () => {
      if (mountedRef.current) setSaveStatus('saving')
      dirtyRef.current = false
      const tags = normalizeTags(cur.tagsInput)
      const resolvedTitle = cur.title.trim() || 'Untitled Note'

      try {
        if (!cur.persistedId) {
          const created = await createNote({
            title: resolvedTitle,
            content: cur.content,
            tags,
            skillId: cur.skillId === 'none' ? null : cur.skillId,
            isPinned: cur.isPinned,
            isFavorite: cur.isFavorite,
            folder: cur.folder,
          })
          const enriched: NoteRecord = {
            ...created,
            isPinned: cur.isPinned,
            isFavorite: cur.isFavorite,
            folder: cur.folder,
          }
          latestRef.current.persistedId = created.id
          if (mountedRef.current) {
            setPersistedId(created.id)
            setUpdatedAt(enriched.updated_at)
            setSaveStatus('saved')
          }
          clearLocalDraft()
          onNoteCreated(enriched)
        } else {
          const updated = await updateNote(cur.persistedId, {
            title: resolvedTitle,
            content: cur.content,
            tags,
            skillId: cur.skillId === 'none' ? null : cur.skillId,
            isPinned: cur.isPinned,
            isFavorite: cur.isFavorite,
            folder: cur.folder,
          })
          const matchedSkill = skills.find(s => s.id === cur.skillId) ?? null
          const optimisticRecord: NoteRecord = updated
            ? {
                ...updated,
                isPinned: cur.isPinned,
                isFavorite: cur.isFavorite,
                folder: cur.folder,
              }
            : {
                id: cur.persistedId,
                title: resolvedTitle,
                content: cur.content,
                tags,
                skillId: cur.skillId === 'none' ? null : cur.skillId,
                skill: matchedSkill,
                isPinned: cur.isPinned,
                isFavorite: cur.isFavorite,
                folder: cur.folder,
                sortOrder: initialNoteSortOrder,
                created_at: initialNoteCreatedAt ?? new Date().toISOString(),
                updated_at: new Date().toISOString(),
              }

          if (mountedRef.current) {
            setUpdatedAt(optimisticRecord.updated_at)
            setSaveStatus('saved')
          }
          clearLocalDraft()
          onNoteUpdated(optimisticRecord)
        }
      } catch (err) {
        console.error(err)
        dirtyRef.current = true
        persistDraftLocally()
        if (mountedRef.current) {
          setSaveStatus('error')
        }
      } finally {
        savingPromiseRef.current = null
      }
    })()

    savingPromiseRef.current = run
    await run
  }, [clearLocalDraft, initialNoteCreatedAt, initialNoteSortOrder, onNoteCreated, onNoteUpdated, persistDraftLocally, skills])

  const markDirty = useCallback(() => {
    dirtyRef.current = true
    setSaveStatus('unsaved')
    persistDraftLocally()
  }, [persistDraftLocally])

  // Debounced auto-save
  useEffect(() => {
    if (!dirtyRef.current) return
    if (!title.trim() && !content.trim()) return

    const timer = setTimeout(() => {
      void saveNow()
    }, 850)

    return () => clearTimeout(timer)
  }, [title, content, tagsInput, folder, skillId, isPinned, isFavorite, saveNow])

  const handleClose = useCallback(() => {
    if (dirtyRef.current && (latestRef.current.title.trim() || latestRef.current.content.trim())) {
      void saveNow()
    } else if (!latestRef.current.title.trim() && !latestRef.current.content.trim()) {
      clearLocalDraft()
    }
    onClose()
  }, [clearLocalDraft, onClose, saveNow])

  useEffect(() => {
    registerCloseHandler(handleClose)
    return () => registerCloseHandler(null)
  }, [handleClose, registerCloseHandler])

  // Global keyboard shortcuts while open: Esc to close, Cmd/Ctrl+S to save, Cmd/Ctrl+Shift+F for focus mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.preventDefault()
        handleClose()
        return
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        void saveNow()
        return
      }
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        setFocusMode(f => !f)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [handleClose, saveNow])

  const handleDelete = async () => {
    if (!persistedId) {
      clearLocalDraft()
      onClose()
      return
    }
    setIsDeleting(true)
    try {
      await deleteNote(persistedId)
      clearLocalDraft()
      success('Note deleted', title || 'Untitled Note')
      onNoteDeleted(persistedId)
      onClose()
    } catch (err) {
      console.error(err)
      showError("Couldn't delete note", 'Please try again.')
      setIsDeleting(false)
    }
  }

  const handleCopyMarkdown = async () => {
    const full = `# ${title || 'Untitled Note'}\n\n${content}`
    try {
      await navigator.clipboard.writeText(full)
      setCopiedMarkdown(true)
      setTimeout(() => setCopiedMarkdown(false), 1500)
    } catch {
      showError('Copy failed', 'Clipboard access is unavailable.')
    }
  }

  const handleCreateFolder = () => {
    const trimmed = newFolderInput.trim()
    if (!trimmed) return
    onAddFolder(trimmed)
    setFolder(trimmed)
    setNewFolderInput('')
    setShowNewFolderInput(false)
    markDirty()
  }

  const previewStats = useMemo(() => summarizeNoteContent(content), [content])

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title || 'Note editor'}
      className="pointer-events-none fixed inset-0 z-[72] flex items-center justify-center md:p-6"
    >
      {/* Morphing Editor Surface */}
      <motion.div
        layoutId={reduceMotion ? undefined : session.layoutId}
        initial={reduceMotion ? { opacity: 0, scale: 0.98 } : undefined}
        animate={reduceMotion ? { opacity: 1, scale: 1 } : undefined}
        transition={
          reduceMotion
            ? { duration: 0.1 }
            : {
                layout: { duration: 0.36, ease: OPEN_EASE },
              }
        }
        style={{
          borderRadius: isMobile ? 0 : 20,
          willChange: 'transform, opacity',
        }}
        onClick={e => e.stopPropagation()}
        className={cn(
          'pointer-events-auto relative z-10 flex min-w-0 flex-col overflow-hidden border border-white/12 bg-[#111114] text-zinc-100 shadow-2xl',
          isMobile
            ? 'h-dvh w-full max-w-full border-0'
            : focusMode
              ? 'h-[min(90vh,840px)] w-[min(94vw,960px)]'
              : 'h-[min(86vh,760px)] w-[min(92vw,860px)]'
        )}
      >
        {/* Staggered Editor Header / Toolbar */}
        <motion.header
          initial={reduceMotion ? false : { opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduceMotion ? { opacity: 0 } : { opacity: 0, transition: { duration: 0.1, ease: CLOSE_EASE } }}
          transition={reduceMotion ? { duration: 0 } : { duration: 0.22, delay: 0.08, ease: OPEN_EASE }}
          className="flex min-w-0 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-[#131317] px-3 py-2.5 sm:px-5"
        >
          {/* Left: Save status & Focus indicator */}
          <div className="flex min-w-0 items-center gap-2">
            <span
              aria-live="polite"
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium',
                saveStatus === 'error'
                  ? 'border-rose-400/30 bg-rose-500/10 text-rose-300'
                  : saveStatus === 'saving'
                    ? 'border-blue-400/25 bg-blue-500/10 text-blue-300'
                    : saveStatus === 'unsaved'
                      ? 'border-amber-400/25 bg-amber-500/10 text-amber-300'
                      : 'border-white/10 bg-white/[0.03] text-zinc-400'
              )}
            >
              {saveStatus === 'saving' ? (
                <>
                  <Loader2 className="size-3 animate-spin" />
                  <span>Saving…</span>
                </>
              ) : saveStatus === 'error' ? (
                <>
                  <CloudAlert className="size-3" />
                  <button type="button" onClick={() => void saveNow()} className="underline cursor-pointer">
                    Retry save
                  </button>
                </>
              ) : saveStatus === 'unsaved' ? (
                <span>Unsaved</span>
              ) : (
                <>
                  <Check className="size-3 text-emerald-400" />
                  <span>{persistedId ? `Saved · ${formatRelativeNoteTime(updatedAt)}` : 'Draft'}</span>
                </>
              )}
            </span>

            <span className="hidden sm:inline text-[11px] text-zinc-500">
              {previewStats.wordCount} {previewStats.wordCount === 1 ? 'word' : 'words'}
            </span>
          </div>

          {/* Right: Quick Actions & Close */}
          <div className="flex shrink-0 items-center gap-1">
            <motion.button
              type="button"
              whileTap={reduceMotion ? undefined : { scale: 0.94 }}
              onClick={() => {
                setIsPinned(v => !v)
                markDirty()
              }}
              aria-label={isPinned ? 'Unpin note' : 'Pin note'}
              aria-pressed={isPinned}
              title={isPinned ? 'Pinned' : 'Pin note'}
              className={cn(
                'inline-flex size-8 items-center justify-center rounded-lg border transition-colors cursor-pointer',
                isPinned
                  ? 'border-blue-400/30 bg-blue-500/15 text-blue-300'
                  : 'border-transparent text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100'
              )}
            >
              <Pin className={cn('size-4', isPinned && 'fill-current')} />
            </motion.button>

            <motion.button
              type="button"
              whileTap={reduceMotion ? undefined : { scale: 0.94 }}
              onClick={() => {
                setIsFavorite(v => !v)
                markDirty()
              }}
              aria-label={isFavorite ? 'Remove favorite' : 'Favorite note'}
              aria-pressed={isFavorite}
              title={isFavorite ? 'Favorited' : 'Favorite'}
              className={cn(
                'inline-flex size-8 items-center justify-center rounded-lg border transition-colors cursor-pointer',
                isFavorite
                  ? 'border-amber-400/30 bg-amber-500/15 text-amber-300'
                  : 'border-transparent text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100'
              )}
            >
              <Star className={cn('size-4', isFavorite && 'fill-current')} />
            </motion.button>

            <button
              type="button"
              onClick={handleCopyMarkdown}
              title="Copy as Markdown"
              aria-label="Copy as Markdown"
              className="hidden sm:inline-flex size-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100 transition-colors cursor-pointer"
            >
              {copiedMarkdown ? <Check className="size-4 text-emerald-400" /> : <Copy className="size-4" />}
            </button>

            <button
              type="button"
              onClick={() => setFocusMode(f => !f)}
              aria-pressed={focusMode}
              title="Focus mode (Cmd/Ctrl+Shift+F)"
              aria-label="Toggle focus mode"
              className={cn(
                'inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors cursor-pointer',
                focusMode
                  ? 'border-blue-400/30 bg-blue-500/15 text-blue-300'
                  : 'border-white/10 bg-white/[0.03] text-zinc-300 hover:bg-white/[0.07]'
              )}
            >
              {focusMode ? <EyeOff className="size-3.5" /> : <Focus className="size-3.5" />}
              <span className="hidden sm:inline">{focusMode ? 'Exit Focus' : 'Focus'}</span>
            </button>

            {persistedId && (
              confirmDelete ? (
                <div className="flex items-center gap-1 rounded-lg border border-rose-400/30 bg-rose-500/10 px-1.5 py-0.5">
                  <button
                    type="button"
                    disabled={isDeleting}
                    onClick={handleDelete}
                    className="px-1.5 py-0.5 text-[11px] font-medium text-rose-300 hover:text-rose-200 cursor-pointer"
                  >
                    {isDeleting ? 'Deleting…' : 'Confirm'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="px-1 py-0.5 text-[11px] text-zinc-400 hover:text-zinc-200 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  aria-label="Delete note"
                  title="Delete note"
                  className="inline-flex size-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-rose-500/10 hover:text-rose-300 transition-colors cursor-pointer"
                >
                  <Trash2 className="size-4" />
                </button>
              )
            )}

            <Button
              type="button"
              size="sm"
              onClick={() => void saveNow()}
              disabled={saveStatus === 'saving' || (!title.trim() && !content.trim())}
              className="h-8 rounded-lg bg-blue-500 px-3 text-xs font-medium text-white hover:bg-blue-400 disabled:opacity-50"
            >
              {saveStatus === 'saving' ? 'Saving…' : 'Save'}
            </Button>

            <button
              type="button"
              onClick={handleClose}
              aria-label="Close editor (Escape)"
              title="Close (Esc)"
              className="inline-flex size-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/[0.07] hover:text-white transition-colors cursor-pointer"
            >
              <X className="size-4" />
            </button>
          </div>
        </motion.header>

        {/* Scrollable Writing Canvas */}
        <motion.div
          initial={reduceMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={reduceMotion ? { opacity: 0 } : { opacity: 0, transition: { duration: 0.1 } }}
          transition={reduceMotion ? { duration: 0 } : { duration: 0.24, delay: 0.1, ease: OPEN_EASE }}
          className="min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden px-4 py-5 sm:px-8 sm:py-6"
        >
          <div className={cn('mx-auto min-w-0 w-full max-w-full space-y-4', focusMode ? 'max-w-[660px]' : 'max-w-[740px]')}>
            {/* Metadata Pills (Hidden in Focus Mode) */}
            {!focusMode && (
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                {/* Folder Selector */}
                <div className="flex min-w-0 items-center gap-1 rounded-lg border border-white/10 bg-[#0c0c0f] pr-1.5">
                  <Select
                    value={folder ?? '__unfiled__'}
                    onValueChange={val => {
                      setFolder(!val || val === '__unfiled__' ? null : val)
                      markDirty()
                    }}
                  >
                    <SelectTrigger
                      aria-label="Note folder"
                      size="sm"
                      className="h-7 border-0 bg-transparent px-2 text-xs text-zinc-200 shadow-none hover:bg-white/[0.04] focus-visible:ring-0"
                    >
                      <Folder className="size-3.5 shrink-0 text-zinc-400" />
                      <SelectValue>
                        {val => (!val || val === '__unfiled__' ? 'Unfiled' : String(val))}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent align="start" className="border-white/12 bg-[#141416] text-zinc-100">
                      <SelectItem value="__unfiled__">Unfiled</SelectItem>
                      {availableFolders.map(f => (
                        <SelectItem key={f} value={f}>
                          {f}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <button
                    type="button"
                    onClick={() => setShowNewFolderInput(v => !v)}
                    title="Create folder"
                    aria-label="Create folder"
                    className="rounded p-1 text-zinc-500 hover:bg-white/[0.06] hover:text-zinc-200 cursor-pointer"
                  >
                    <Plus className="size-3" />
                  </button>
                </div>

                {showNewFolderInput && (
                  <div className="flex items-center gap-1 rounded-lg border border-blue-400/30 bg-[#0c0c0f] px-2 py-0.5">
                    <input
                      type="text"
                      value={newFolderInput}
                      onChange={e => setNewFolderInput(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          handleCreateFolder()
                        } else if (e.key === 'Escape') {
                          e.stopPropagation()
                          setShowNewFolderInput(false)
                        }
                      }}
                      placeholder="Folder name…"
                      className="w-24 bg-transparent text-xs text-zinc-100 placeholder:text-zinc-600 outline-none"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={handleCreateFolder}
                      className="text-[11px] font-medium text-blue-300 hover:text-blue-200 cursor-pointer"
                    >
                      Add
                    </button>
                  </div>
                )}

                {/* Linked Skill Selector */}
                <Select
                  value={skillId}
                  onValueChange={val => {
                    if (!val) return
                    setSkillId(val)
                    markDirty()
                  }}
                >
                  <SelectTrigger
                    aria-label="Related skill"
                    size="sm"
                    className="h-[30px] max-w-[190px] rounded-lg border-white/10 bg-[#0c0c0f] px-2.5 text-xs text-zinc-300 hover:bg-white/[0.04]"
                  >
                    <SelectValue>
                      {val => {
                        if (!val || val === 'none') return 'No skill link'
                        const found = skills.find(s => s.id === val)
                        return found ? `Skill: ${found.name}` : 'No skill link'
                      }}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent align="start" className="border-white/12 bg-[#141416] text-zinc-100">
                    <SelectItem value="none">No skill link</SelectItem>
                    {skills.map(s => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                {/* Tags Input */}
                <div className="flex min-w-0 flex-1 basis-[180px] items-center gap-1.5 rounded-lg border border-white/10 bg-[#0c0c0f] px-2.5 py-1">
                  <Tag className="size-3.5 shrink-0 text-zinc-500" />
                  <input
                    type="text"
                    aria-label="Tags (comma separated)"
                    value={tagsInput}
                    onChange={e => {
                      setTagsInput(e.target.value)
                      markDirty()
                    }}
                    placeholder="Tags: react, architecture, hooks"
                    className="min-w-0 w-full bg-transparent text-xs text-zinc-200 placeholder:text-zinc-600 outline-none"
                  />
                </div>
              </div>
            )}

            {/* Title Input */}
            <input
              ref={titleInputRef}
              type="text"
              aria-label="Note title"
              value={title}
              onChange={e => {
                setTitle(e.target.value)
                markDirty()
              }}
              placeholder="Note title…"
              className="block min-w-0 w-full max-w-full bg-transparent text-2xl sm:text-3xl font-bold tracking-tight text-white placeholder:text-zinc-600 outline-none"
            />

            {/* Rich Block Editor */}
            <RichBlockEditor
              editorKey={session.key}
              value={content}
              focusMode={focusMode}
              onChange={nextMarkdown => {
                setContent(nextMarkdown)
                markDirty()
              }}
              onRequestFocusTitle={() => titleInputRef.current?.focus()}
            />
          </div>
        </motion.div>

        {/* Subtle Keyboard Hint Footer */}
        {!focusMode && (
          <div className="hidden sm:flex shrink-0 items-center justify-between border-t border-white/[0.06] bg-[#0e0e11] px-5 py-2 text-[11px] text-zinc-500">
            <span>
              Type <kbd className="rounded border border-white/10 bg-white/[0.04] px-1 font-mono text-zinc-300">/</kbd> for blocks,{' '}
              <kbd className="rounded border border-white/10 bg-white/[0.04] px-1 font-mono text-zinc-300">#</kbd> headings,{' '}
              <kbd className="rounded border border-white/10 bg-white/[0.04] px-1 font-mono text-zinc-300">[]</kbd> checklist,{' '}
              <kbd className="rounded border border-white/10 bg-white/[0.04] px-1 font-mono text-zinc-300">```</kbd> code
            </span>
            <span>
              <kbd className="rounded border border-white/10 bg-white/[0.04] px-1 font-mono text-zinc-300">Cmd/Ctrl+S</kbd> save ·{' '}
              <kbd className="rounded border border-white/10 bg-white/[0.04] px-1 font-mono text-zinc-300">Esc</kbd> close
            </span>
          </div>
        )}
      </motion.div>
    </div>
  )
}
