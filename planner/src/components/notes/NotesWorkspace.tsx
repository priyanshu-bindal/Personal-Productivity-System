'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { LayoutGroup, Reorder, motion, useDragControls, useReducedMotion } from 'framer-motion'
import {
  FileText,
  Folder,
  FolderPlus,
  LayoutGrid,
  List as ListIcon,
  Pin,
  Plus,
  Search,
  Sparkles,
  Star,
  Tag,
  X,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useToast } from '@/components/ui/toast-provider'
import { clearNotesFolder, deleteNote, duplicateNote, reorderNotes, updateNote } from '@/lib/actions'
import {
  DEFAULT_NOTE_FOLDERS,
  NOTE_TEMPLATES,
  type NoteCollectionFilter,
  type NoteRecord,
  type NoteSkillSummary,
  type NoteSortOption,
  type NoteTemplate,
  type NoteViewMode,
} from '@/lib/notes-types'
import { NoteCard } from './NoteCard'
import { NoteEditorOverlay, type EditorSession } from './NoteEditorOverlay'

interface LocalNoteOverride {
  isPinned?: boolean
  isFavorite?: boolean
  folder?: string | null
  sortOrder?: number | null
}

interface WorkspaceLocalPrefs {
  viewMode?: NoteViewMode
  sortBy?: NoteSortOption
  customFolders?: string[]
  hiddenDefaultFolders?: string[]
  overrides?: Record<string, LocalNoteOverride>
}

const SORT_LABELS: Record<NoteSortOption, string> = {
  updated: 'Recently updated',
  newest: 'Newest created',
  oldest: 'Oldest created',
  title: 'Title A–Z',
  custom: 'Custom order',
}

const OPEN_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1]
const CLOSE_EASE: [number, number, number, number] = [0.42, 0, 0.58, 1]

function useIsMobileViewport(): boolean {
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

interface ReorderableListCardProps {
  note: NoteRecord
  isExpanded: boolean
  isExitingToThisCard: boolean
  availableFolders: string[]
  canMoveUp: boolean
  canMoveDown: boolean
  onOpen: (note: NoteRecord, triggerEl: HTMLElement | null) => void
  onTogglePin: (note: NoteRecord) => void
  onToggleFavorite: (note: NoteRecord) => void
  onAssignFolder: (note: NoteRecord, folder: string | null) => void
  onDuplicate: (note: NoteRecord) => void
  onDelete: (note: NoteRecord) => void
  onMoveStep: (noteId: string, direction: 'up' | 'down') => void
  onExitAnimationDone: (noteId: string) => void
  registerCardRef: (noteId: string, el: HTMLElement | null) => void
}

function ReorderableListCard({
  note,
  isExpanded,
  isExitingToThisCard,
  availableFolders,
  canMoveUp,
  canMoveDown,
  onOpen,
  onTogglePin,
  onToggleFavorite,
  onAssignFolder,
  onDuplicate,
  onDelete,
  onMoveStep,
  onExitAnimationDone,
  registerCardRef,
}: ReorderableListCardProps) {
  const dragControls = useDragControls()

  return (
    <Reorder.Item
      value={note}
      dragListener={false}
      dragControls={dragControls}
      as="div"
      className="min-w-0 w-full max-w-full list-none"
    >
      <NoteCard
        note={note}
        viewMode="list"
        isExpanded={isExpanded}
        isExitingToThisCard={isExitingToThisCard}
        onExitAnimationDone={onExitAnimationDone}
        availableFolders={availableFolders}
        canMoveUp={canMoveUp}
        canMoveDown={canMoveDown}
        onOpen={onOpen}
        onTogglePin={onTogglePin}
        onToggleFavorite={onToggleFavorite}
        onAssignFolder={onAssignFolder}
        onDuplicate={onDuplicate}
        onDelete={onDelete}
        onMoveStep={onMoveStep}
        dragControls={dragControls}
        registerCardRef={registerCardRef}
      />
    </Reorder.Item>
  )
}

const PREFS_EVENT = 'focusflow-notes-prefs'

function useLocalPrefs(storageKey: string): [WorkspaceLocalPrefs, (updater: (prev: WorkspaceLocalPrefs) => WorkspaceLocalPrefs) => void] {
  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      const handleStorage = (e: StorageEvent) => {
        if (e.key === null || e.key === storageKey) onStoreChange()
      }
      window.addEventListener('storage', handleStorage)
      window.addEventListener(PREFS_EVENT, onStoreChange)
      return () => {
        window.removeEventListener('storage', handleStorage)
        window.removeEventListener(PREFS_EVENT, onStoreChange)
      }
    },
    [storageKey]
  )

  const getSnapshot = useCallback(() => {
    try {
      return localStorage.getItem(storageKey) ?? '{}'
    } catch {
      return '{}'
    }
  }, [storageKey])

  const getServerSnapshot = useCallback(() => '{}', [])

  const raw = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
  const prefs = useMemo<WorkspaceLocalPrefs>(() => {
    try {
      return JSON.parse(raw) as WorkspaceLocalPrefs
    } catch {
      return {}
    }
  }, [raw])

  const updatePrefs = useCallback(
    (updater: (prev: WorkspaceLocalPrefs) => WorkspaceLocalPrefs) => {
      try {
        const currentRaw = localStorage.getItem(storageKey)
        const current: WorkspaceLocalPrefs = currentRaw ? JSON.parse(currentRaw) : {}
        const next = updater(current)
        localStorage.setItem(storageKey, JSON.stringify(next))
        window.dispatchEvent(new Event(PREFS_EVENT))
      } catch {
        // Ignore storage errors
      }
    },
    [storageKey]
  )

  return [prefs, updatePrefs]
}

export function NotesWorkspace({
  initialNotes,
  skills,
  userId,
}: {
  initialNotes: NoteRecord[]
  skills: NoteSkillSummary[]
  userId: string
}) {
  const reduceMotion = useReducedMotion() ?? false
  const isMobile = useIsMobileViewport()
  const { success, error: showError } = useToast()

  const storageKey = `focusflow:notes-workspace:${userId}`
  const [prefs, persistPrefs] = useLocalPrefs(storageKey)

  const [notesState, setNotes] = useState<NoteRecord[]>(initialNotes)
  const [prevInitialNotes, setPrevInitialNotes] = useState<NoteRecord[]>(initialNotes)
  if (initialNotes !== prevInitialNotes) {
    setPrevInitialNotes(initialNotes)
    setNotes(initialNotes)
  }

  const notes = useMemo(() => {
    const overrides = prefs.overrides ?? {}
    return notesState.map(n => {
      const ov = overrides[n.id]
      if (!ov) return n
      return {
        ...n,
        isPinned: n.isPinned || Boolean(ov.isPinned),
        isFavorite: n.isFavorite || Boolean(ov.isFavorite),
        folder: n.folder ?? ov.folder ?? null,
        sortOrder: n.sortOrder ?? ov.sortOrder ?? null,
      }
    })
  }, [prefs.overrides, notesState])

  const customFolders = useMemo(() => (prefs.customFolders ?? []).filter(Boolean), [prefs.customFolders])
  const hiddenDefaultFolders = useMemo(
    () => (prefs.hiddenDefaultFolders ?? []).filter(Boolean),
    [prefs.hiddenDefaultFolders]
  )
  const viewMode: NoteViewMode = prefs.viewMode === 'list' ? 'list' : 'grid'
  const sortBy: NoteSortOption =
    prefs.sortBy === 'newest' ||
    prefs.sortBy === 'oldest' ||
    prefs.sortBy === 'title' ||
    prefs.sortBy === 'custom'
      ? prefs.sortBy
      : 'updated'

  const [collectionFilter, setCollectionFilter] = useState<NoteCollectionFilter>('all')
  const [selectedTag, setSelectedTag] = useState<string | null>(null)
  const [selectedSkillId, setSelectedSkillId] = useState<string>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [showNewFolderForm, setShowNewFolderForm] = useState(false)
  const [newFolderName, setNewFolderName] = useState('')

  const [activeSession, setActiveSession] = useState<EditorSession | null>(null)
  const [exitingLayoutId, setExitingLayoutId] = useState<string | null>(null)
  const [draggedNoteId, setDraggedNoteId] = useState<string | null>(null)
  const [dragOverNoteId, setDragOverNoteId] = useState<string | null>(null)

  const searchInputRef = useRef<HTMLInputElement | null>(null)
  const triggerElementRef = useRef<HTMLElement | null>(null)
  const cardRefs = useRef<Map<string, HTMLElement>>(new Map())
  const createBtnRef = useRef<HTMLButtonElement | null>(null)

  const handleSetViewMode = useCallback(
    (mode: NoteViewMode) => {
      persistPrefs(prev => ({ ...prev, viewMode: mode }))
    },
    [persistPrefs]
  )

  const handleSetSortBy = useCallback(
    (sort: NoteSortOption) => {
      persistPrefs(prev => ({ ...prev, sortBy: sort }))
    },
    [persistPrefs]
  )

  const handleAddFolder = useCallback(
    (name: string) => {
      const trimmed = name.trim()
      if (!trimmed) return
      persistPrefs(prev => {
        const existing = prev.customFolders ?? []
        const hidden = (prev.hiddenDefaultFolders ?? []).filter(f => f !== trimmed)
        const isDefault = (DEFAULT_NOTE_FOLDERS as readonly string[]).includes(trimmed)
        const nextCustom = isDefault || existing.includes(trimmed) ? existing : [...existing, trimmed]
        return { ...prev, customFolders: nextCustom, hiddenDefaultFolders: hidden }
      })
    },
    [persistPrefs]
  )

  const handleDeleteFolder = useCallback(
    async (folderName: string) => {
      const notesInFolder = notes.filter(n => n.folder === folderName)
      if (notesInFolder.length > 0) {
        const confirmed = confirm(
          `Delete folder "${folderName}"? ${notesInFolder.length} ${notesInFolder.length === 1 ? 'note' : 'notes'} inside will be moved to Unfiled.`
        )
        if (!confirmed) return
      }

      setNotes(prev => prev.map(n => (n.folder === folderName ? { ...n, folder: null } : n)))

      persistPrefs(prev => {
        const nextCustom = (prev.customFolders ?? []).filter(f => f !== folderName)
        const isDefault = (DEFAULT_NOTE_FOLDERS as readonly string[]).includes(folderName)
        const prevHidden = prev.hiddenDefaultFolders ?? []
        const nextHidden =
          isDefault && !prevHidden.includes(folderName) ? [...prevHidden, folderName] : prevHidden

        const nextOverrides = { ...(prev.overrides ?? {}) }
        for (const n of notesInFolder) {
          nextOverrides[n.id] = { ...(nextOverrides[n.id] ?? {}), folder: null }
        }

        return {
          ...prev,
          customFolders: nextCustom,
          hiddenDefaultFolders: nextHidden,
          overrides: nextOverrides,
        }
      })

      if (collectionFilter === `folder:${folderName}`) {
        setCollectionFilter('all')
      }

      try {
        if (notesInFolder.length > 0) {
          await clearNotesFolder(folderName)
        }
        success('Folder deleted', folderName)
      } catch (err) {
        console.error(err)
        showError("Couldn't remove folder from notes", 'Please try again.')
      }
    },
    [collectionFilter, notes, persistPrefs, showError, success]
  )

  const availableFolders = useMemo(() => {
    const hiddenSet = new Set(hiddenDefaultFolders)
    const set = new Set<string>()
    for (const f of DEFAULT_NOTE_FOLDERS) {
      if (!hiddenSet.has(f)) set.add(f)
    }
    for (const f of customFolders) set.add(f)
    for (const n of notes) {
      if (n.folder) set.add(n.folder)
    }
    return Array.from(set)
  }, [customFolders, hiddenDefaultFolders, notes])

  const allTags = useMemo(() => {
    const counts = new Map<string, number>()
    for (const n of notes) {
      for (const t of n.tags) {
        counts.set(t, (counts.get(t) ?? 0) + 1)
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([tag, count]) => ({ tag, count }))
  }, [notes])

  const stats = useMemo(() => {
    let pinned = 0
    let favorites = 0
    const usedFolders = new Set<string>()
    for (const n of notes) {
      if (n.isPinned) pinned += 1
      if (n.isFavorite) favorites += 1
      if (n.folder) usedFolders.add(n.folder)
    }
    return {
      total: notes.length,
      pinned,
      favorites,
      folders: usedFolders.size,
    }
  }, [notes])

  const filteredAndSortedNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()

    const filtered = notes.filter(note => {
      if (collectionFilter === 'pinned' && !note.isPinned) return false
      if (collectionFilter === 'favorites' && !note.isFavorite) return false
      if (collectionFilter === 'unfiled' && note.folder) return false
      if (collectionFilter.startsWith('folder:')) {
        const targetFolder = collectionFilter.slice('folder:'.length)
        if (note.folder !== targetFolder) return false
      }
      if (selectedTag && !note.tags.includes(selectedTag)) return false
      if (selectedSkillId !== 'all' && note.skillId !== selectedSkillId) return false

      if (!q) return true
      return (
        note.title.toLowerCase().includes(q) ||
        note.content.toLowerCase().includes(q) ||
        (note.folder && note.folder.toLowerCase().includes(q)) ||
        (note.skill?.name && note.skill.name.toLowerCase().includes(q)) ||
        note.tags.some(t => t.toLowerCase().includes(q))
      )
    })

    const sorted = [...filtered].sort((a, b) => {
      if (sortBy === 'custom') {
        const ao = a.sortOrder ?? Number.MAX_SAFE_INTEGER
        const bo = b.sortOrder ?? Number.MAX_SAFE_INTEGER
        if (ao !== bo) return ao - bo
      }
      if (sortBy === 'title') {
        return a.title.localeCompare(b.title)
      }
      if (sortBy === 'oldest') {
        return new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      }
      if (sortBy === 'newest') {
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      }
      // 'updated' default
      return (
        new Date(b.updated_at || b.created_at).getTime() -
        new Date(a.updated_at || a.created_at).getTime()
      )
    })

    return sorted
  }, [notes, searchQuery, collectionFilter, selectedTag, selectedSkillId, sortBy])

  const shouldSplitPinned =
    collectionFilter === 'all' &&
    !searchQuery.trim() &&
    !selectedTag &&
    selectedSkillId === 'all' &&
    sortBy !== 'custom'

  const pinnedNotes = useMemo(
    () => (shouldSplitPinned ? filteredAndSortedNotes.filter(n => n.isPinned) : []),
    [filteredAndSortedNotes, shouldSplitPinned]
  )

  const regularNotes = useMemo(
    () => (shouldSplitPinned ? filteredAndSortedNotes.filter(n => !n.isPinned) : filteredAndSortedNotes),
    [filteredAndSortedNotes, shouldSplitPinned]
  )

  const registerCardRef = useCallback((noteId: string, el: HTMLElement | null) => {
    if (el) {
      cardRefs.current.set(noteId, el)
    } else {
      cardRefs.current.delete(noteId)
    }
  }, [])

  const openNoteEditor = useCallback((note: NoteRecord, triggerEl: HTMLElement | null) => {
    triggerElementRef.current = triggerEl
    setExitingLayoutId(null)
    const now = Date.now()
    setActiveSession({
      key: `edit-${note.id}-${now}`,
      mode: 'edit',
      layoutId: `note-card-${note.id}`,
      openedAt: now,
      note,
    })
  }, [])

  const openCreateEditor = useCallback(
    (opts?: { template?: NoteTemplate; triggerEl?: HTMLElement | null; prefillTitle?: string }) => {
      triggerElementRef.current = opts?.triggerEl ?? createBtnRef.current
      setExitingLayoutId(null)
      const tpl = opts?.template
      const activeFolder = collectionFilter.startsWith('folder:')
        ? collectionFilter.slice('folder:'.length)
        : null
      const now = Date.now()

      setActiveSession({
        key: `create-${now}`,
        mode: 'create',
        layoutId: tpl ? `note-template-${tpl.id}` : 'note-editor-create',
        openedAt: now,
        initialTitle: tpl ? tpl.title : opts?.prefillTitle ?? '',
        initialContent: tpl ? tpl.content : '',
        initialTags: tpl ? tpl.tags : selectedTag ? [selectedTag] : [],
        initialFolder: tpl ? tpl.folder : activeFolder,
        initialSkillId: selectedSkillId !== 'all' ? selectedSkillId : null,
      })
    },
    [collectionFilter, selectedSkillId, selectedTag]
  )

  const closeEditor = useCallback(() => {
    const closingLayoutId = activeSession?.layoutId ?? null
    setExitingLayoutId(closingLayoutId)
    setActiveSession(null)

    const targetToFocus = triggerElementRef.current
    if (targetToFocus) {
      requestAnimationFrame(() => {
        targetToFocus.focus({ preventScroll: true })
      })
    }
  }, [activeSession])

  // Global keyboard shortcuts when workspace is idle: 'n' -> new note, '/' -> focus search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (activeSession) return
      const target = e.target as HTMLElement | null
      const tagName = target?.tagName?.toLowerCase()
      const isTyping =
        tagName === 'input' ||
        tagName === 'textarea' ||
        tagName === 'select' ||
        Boolean(target?.isContentEditable)
      if (isTyping || e.metaKey || e.ctrlKey || e.altKey) return

      if (e.key === '/') {
        e.preventDefault()
        searchInputRef.current?.focus()
      } else if (e.key.toLowerCase() === 'n') {
        e.preventDefault()
        openCreateEditor({ triggerEl: createBtnRef.current })
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [activeSession, openCreateEditor])

  const saveLocalMetaOverride = useCallback(
    (noteId: string, patch: LocalNoteOverride) => {
      persistPrefs(prev => ({
        ...prev,
        overrides: {
          ...(prev.overrides ?? {}),
          [noteId]: {
            ...(prev.overrides?.[noteId] ?? {}),
            ...patch,
          },
        },
      }))
    },
    [persistPrefs]
  )

  const handleTogglePin = useCallback(
    async (note: NoteRecord) => {
      const nextPinned = !note.isPinned
      setNotes(prev => prev.map(n => (n.id === note.id ? { ...n, isPinned: nextPinned } : n)))
      saveLocalMetaOverride(note.id, { isPinned: nextPinned })
      try {
        await updateNote(note.id, { isPinned: nextPinned })
      } catch (err) {
        console.error(err)
        showError("Couldn't update pin", 'Please try again.')
      }
    },
    [saveLocalMetaOverride, showError]
  )

  const handleToggleFavorite = useCallback(
    async (note: NoteRecord) => {
      const nextFav = !note.isFavorite
      setNotes(prev => prev.map(n => (n.id === note.id ? { ...n, isFavorite: nextFav } : n)))
      saveLocalMetaOverride(note.id, { isFavorite: nextFav })
      try {
        await updateNote(note.id, { isFavorite: nextFav })
      } catch (err) {
        console.error(err)
        showError("Couldn't update favorite", 'Please try again.')
      }
    },
    [saveLocalMetaOverride, showError]
  )

  const handleAssignFolder = useCallback(
    async (note: NoteRecord, folder: string | null) => {
      setNotes(prev => prev.map(n => (n.id === note.id ? { ...n, folder } : n)))
      saveLocalMetaOverride(note.id, { folder })
      try {
        await updateNote(note.id, { folder })
        success('Folder updated', folder || 'Unfiled')
      } catch (err) {
        console.error(err)
        showError("Couldn't move note", 'Please try again.')
      }
    },
    [saveLocalMetaOverride, showError, success]
  )

  const handleDuplicate = useCallback(
    async (note: NoteRecord) => {
      try {
        const created = await duplicateNote(note.id)
        const enriched: NoteRecord = {
          ...created,
          folder: note.folder,
          isFavorite: note.isFavorite,
          isPinned: false,
        }
        setNotes(prev => [enriched, ...prev])
        success('Note duplicated', enriched.title)
      } catch (err) {
        console.error(err)
        showError("Couldn't duplicate note", 'Please try again.')
      }
    },
    [showError, success]
  )

  const handleDelete = useCallback(
    async (note: NoteRecord) => {
      if (!confirm(`Delete "${note.title || 'Untitled Note'}"?`)) return
      const previous = notes
      setNotes(prev => prev.filter(n => n.id !== note.id))
      try {
        await deleteNote(note.id)
        success('Note deleted', note.title)
      } catch (err) {
        console.error(err)
        setNotes(previous)
        showError("Couldn't delete note", 'Please try again.')
      }
    },
    [notes, showError, success]
  )

  const commitReorder = useCallback(
    async (orderedSubset: NoteRecord[]) => {
      const subsetIds = new Set(orderedSubset.map(n => n.id))
      const remaining = notes.filter(n => !subsetIds.has(n.id))
      const merged = [...orderedSubset, ...remaining].map((n, index) => ({
        ...n,
        sortOrder: index,
      }))

      setNotes(merged)
      handleSetSortBy('custom')

      persistPrefs(prev => {
        const nextOverrides = { ...(prev.overrides ?? {}) }
        merged.forEach(n => {
          nextOverrides[n.id] = { ...(nextOverrides[n.id] ?? {}), sortOrder: n.sortOrder }
        })
        return { ...prev, sortBy: 'custom', overrides: nextOverrides }
      })

      try {
        await reorderNotes(merged.map(n => n.id))
      } catch (err) {
        console.error(err)
      }
    },
    [handleSetSortBy, notes, persistPrefs]
  )

  const handleMoveStep = useCallback(
    (noteId: string, direction: 'up' | 'down') => {
      const list = [...filteredAndSortedNotes]
      const idx = list.findIndex(n => n.id === noteId)
      if (idx === -1) return
      const targetIdx = direction === 'up' ? idx - 1 : idx + 1
      if (targetIdx < 0 || targetIdx >= list.length) return
      const [moved] = list.splice(idx, 1)
      list.splice(targetIdx, 0, moved)
      void commitReorder(list)
    },
    [commitReorder, filteredAndSortedNotes]
  )

  const handleDropOnNote = useCallback(
    (targetNoteId: string) => {
      if (!draggedNoteId || draggedNoteId === targetNoteId) {
        setDraggedNoteId(null)
        setDragOverNoteId(null)
        return
      }
      const list = [...filteredAndSortedNotes]
      const fromIdx = list.findIndex(n => n.id === draggedNoteId)
      const toIdx = list.findIndex(n => n.id === targetNoteId)
      if (fromIdx !== -1 && toIdx !== -1) {
        const [moved] = list.splice(fromIdx, 1)
        list.splice(toIdx, 0, moved)
        void commitReorder(list)
      }
      setDraggedNoteId(null)
      setDragOverNoteId(null)
    },
    [commitReorder, draggedNoteId, filteredAndSortedNotes]
  )

  const handleNoteCreated = useCallback(
    (created: NoteRecord) => {
      saveLocalMetaOverride(created.id, {
        isPinned: created.isPinned,
        isFavorite: created.isFavorite,
        folder: created.folder,
      })
      setNotes(prev => {
        if (prev.some(n => n.id === created.id)) {
          return prev.map(n => (n.id === created.id ? created : n))
        }
        return [created, ...prev]
      })
    },
    [saveLocalMetaOverride]
  )

  const handleNoteUpdated = useCallback(
    (updated: NoteRecord) => {
      saveLocalMetaOverride(updated.id, {
        isPinned: updated.isPinned,
        isFavorite: updated.isFavorite,
        folder: updated.folder,
      })
      setNotes(prev => prev.map(n => (n.id === updated.id ? updated : n)))
    },
    [saveLocalMetaOverride]
  )

  const handleNoteDeleted = useCallback((noteId: string) => {
    setNotes(prev => prev.filter(n => n.id !== noteId))
  }, [])

  const handleCreateFolderFromBar = (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = newFolderName.trim()
    if (!trimmed) return
    handleAddFolder(trimmed)
    setCollectionFilter(`folder:${trimmed}`)
    setNewFolderName('')
    setShowNewFolderForm(false)
  }

  const folderTabs: Array<{ id: NoteCollectionFilter; label: string; count?: number }> = [
    { id: 'all', label: 'All Notes', count: stats.total },
    { id: 'pinned', label: 'Pinned', count: stats.pinned },
    { id: 'favorites', label: 'Favorites', count: stats.favorites },
    { id: 'unfiled', label: 'Unfiled' },
    ...availableFolders.map(f => ({ id: `folder:${f}` as NoteCollectionFilter, label: f })),
  ]

  const isCreateButtonExpanded =
    activeSession?.mode === 'create' && activeSession.layoutId === 'note-editor-create'
  const isCreateButtonExiting = exitingLayoutId === 'note-editor-create'

  const renderGridCards = (list: NoteRecord[]) => (
    <div className="grid min-w-0 grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
      {list.map((note, idx) => {
        const isExpanded =
          activeSession?.mode === 'edit' && activeSession.note?.id === note.id
        const isExiting = exitingLayoutId === `note-card-${note.id}`
        return (
          <NoteCard
            key={note.id}
            note={note}
            viewMode="grid"
            isExpanded={isExpanded}
            isExitingToThisCard={isExiting}
            onExitAnimationDone={() => setExitingLayoutId(null)}
            availableFolders={availableFolders}
            canMoveUp={idx > 0}
            canMoveDown={idx < list.length - 1}
            onOpen={openNoteEditor}
            onTogglePin={handleTogglePin}
            onToggleFavorite={handleToggleFavorite}
            onAssignFolder={handleAssignFolder}
            onDuplicate={handleDuplicate}
            onDelete={handleDelete}
            onMoveStep={handleMoveStep}
            onDragStartNote={id => setDraggedNoteId(id)}
            onDragOverNote={id => setDragOverNoteId(id)}
            onDropOnNote={handleDropOnNote}
            isDragTarget={dragOverNoteId === note.id && draggedNoteId !== note.id}
            registerCardRef={registerCardRef}
          />
        )
      })}
    </div>
  )

  const renderListCards = (list: NoteRecord[]) => (
    <Reorder.Group
      axis="y"
      values={list}
      onReorder={reordered => void commitReorder(reordered)}
      as="div"
      className="flex min-w-0 w-full flex-col gap-2.5"
    >
      {list.map((note, idx) => {
        const isExpanded =
          activeSession?.mode === 'edit' && activeSession.note?.id === note.id
        const isExiting = exitingLayoutId === `note-card-${note.id}`
        return (
          <ReorderableListCard
            key={note.id}
            note={note}
            isExpanded={isExpanded}
            isExitingToThisCard={isExiting}
            onExitAnimationDone={() => setExitingLayoutId(null)}
            availableFolders={availableFolders}
            canMoveUp={idx > 0}
            canMoveDown={idx < list.length - 1}
            onOpen={openNoteEditor}
            onTogglePin={handleTogglePin}
            onToggleFavorite={handleToggleFavorite}
            onAssignFolder={handleAssignFolder}
            onDuplicate={handleDuplicate}
            onDelete={handleDelete}
            onMoveStep={handleMoveStep}
            registerCardRef={registerCardRef}
          />
        )
      })}
    </Reorder.Group>
  )

  return (
    <LayoutGroup id="notes-workspace">
      <div className="min-w-0 w-full max-w-full space-y-5">
        {/* Compact Workspace Header */}
        <header className="flex min-w-0 flex-col gap-4 border-b border-white/[0.08] pb-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">Notes</h1>
              <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                <span className="rounded-md border border-white/10 bg-[#111114] px-2 py-0.5">
                  {stats.total} {stats.total === 1 ? 'note' : 'notes'}
                </span>
                {stats.pinned > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-blue-400/20 bg-blue-500/10 px-2 py-0.5 text-blue-300">
                    <Pin className="size-2.5" /> {stats.pinned}
                  </span>
                )}
                {stats.favorites > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#111114] px-2 py-0.5 text-zinc-300">
                    <Star className="size-2.5 text-amber-300" /> {stats.favorites}
                  </span>
                )}
              </div>
            </div>
            <p className="text-xs sm:text-sm text-zinc-400">
              Your personal knowledge workspace for concepts, checklists, and code snippets.
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {/* Templates Quick Menu */}
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    type="button"
                    variant="outline"
                    className="h-9 rounded-xl border-white/10 bg-[#111114] px-3 text-xs font-medium text-zinc-200 hover:bg-white/[0.06]"
                  />
                }
              >
                <Sparkles className="size-3.5 mr-1.5 text-blue-400" />
                Templates
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64">
                <DropdownMenuLabel className="text-xs text-zinc-400">Start from template</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {NOTE_TEMPLATES.map(tpl => (
                  <DropdownMenuItem
                    key={tpl.id}
                    onClick={() => openCreateEditor({ template: tpl })}
                    className="flex flex-col items-start gap-0.5 py-2"
                  >
                    <span className="text-xs font-medium text-zinc-100">{tpl.name}</span>
                    <span className="text-[11px] text-zinc-500 line-clamp-1">{tpl.description}</span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            {/* New Note Button (morphs into editor!) */}
            {isCreateButtonExpanded ? (
              <div
                aria-hidden="true"
                className="inline-flex h-9 items-center gap-1.5 rounded-xl px-4 text-xs font-semibold opacity-0 pointer-events-none select-none"
              >
                <Plus className="size-4" />
                <span>New Note</span>
              </div>
            ) : (
              <motion.button
                ref={createBtnRef}
                type="button"
                layoutId={reduceMotion ? undefined : 'note-editor-create'}
                transition={
                  reduceMotion
                    ? { duration: 0 }
                    : {
                        layout: isCreateButtonExiting
                          ? { duration: 0.28, ease: CLOSE_EASE }
                          : { duration: 0.34, ease: OPEN_EASE },
                      }
                }
                onLayoutAnimationComplete={() => {
                  if (isCreateButtonExiting) setExitingLayoutId(null)
                }}
                style={{
                  borderRadius: 12,
                  zIndex: isCreateButtonExiting ? 75 : undefined,
                }}
                whileHover={reduceMotion ? undefined : { scale: 1.02 }}
                whileTap={reduceMotion ? undefined : { scale: 0.97 }}
                onClick={() => openCreateEditor({ triggerEl: createBtnRef.current })}
                className="relative inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-blue-500 px-4 text-xs sm:text-[13px] font-semibold text-white shadow-sm hover:bg-blue-400 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
              >
                <Plus className="size-4" />
                <span>New Note</span>
              </motion.button>
            )}
          </div>
        </header>

        {/* Compact Folders Rail + Controls */}
        <section aria-label="Workspace filters" className="min-w-0 space-y-3">
          {/* Folder Pills Row */}
          <div className="flex min-w-0 items-center gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
            {folderTabs.map(tab => {
              const active = collectionFilter === tab.id
              const isUserFolder = tab.id.startsWith('folder:')
              const folderName = isUserFolder ? tab.id.slice('folder:'.length) : null
              return (
                <div
                  key={tab.id}
                  className={cn(
                    'group/folder relative inline-flex h-8 shrink-0 items-center rounded-xl transition-colors',
                    active ? 'text-white' : 'text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200'
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId={reduceMotion ? undefined : 'notes-folder-pill'}
                      transition={
                        reduceMotion
                          ? { duration: 0 }
                          : { type: 'spring', stiffness: 460, damping: 36 }
                      }
                      className="pointer-events-none absolute inset-0 rounded-xl border border-blue-400/25 bg-blue-500/[0.14]"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => setCollectionFilter(tab.id)}
                    className={cn(
                      'relative inline-flex h-full cursor-pointer items-center gap-1.5 rounded-xl text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-blue-400/60',
                      isUserFolder ? 'pl-3 pr-1.5' : 'px-3'
                    )}
                  >
                    {isUserFolder && <Folder className="size-3 text-blue-300" />}
                    <span className="max-w-[140px] truncate">{tab.label}</span>
                    {tab.count !== undefined && (
                      <span className={cn('text-[10px]', active ? 'text-blue-200' : 'text-zinc-500')}>
                        {tab.count}
                      </span>
                    )}
                  </button>
                  {folderName && (
                    <button
                      type="button"
                      onClick={e => {
                        e.stopPropagation()
                        void handleDeleteFolder(folderName)
                      }}
                      aria-label={`Delete folder ${folderName}`}
                      title={`Delete folder "${folderName}"`}
                      className={cn(
                        'relative mr-1.5 inline-flex size-4 shrink-0 cursor-pointer items-center justify-center rounded-md text-zinc-400 transition-opacity hover:bg-white/10 hover:text-rose-300 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-blue-400',
                        active ? 'opacity-90' : 'opacity-0 group-hover/folder:opacity-100 focus-within:opacity-100'
                      )}
                    >
                      <X className="size-3" />
                    </button>
                  )}
                </div>
              )
            })}

            {showNewFolderForm ? (
              <form
                onSubmit={handleCreateFolderFromBar}
                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-xl border border-blue-400/35 bg-[#111114] px-2"
              >
                <input
                  type="text"
                  value={newFolderName}
                  onChange={e => setNewFolderName(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Escape') {
                      setShowNewFolderForm(false)
                      setNewFolderName('')
                    }
                  }}
                  placeholder="Folder name…"
                  className="w-24 bg-transparent text-xs text-zinc-100 placeholder:text-zinc-600 outline-none"
                  autoFocus
                />
                <button
                  type="submit"
                  className="text-[11px] font-medium text-blue-300 hover:text-blue-200 cursor-pointer"
                >
                  Add
                </button>
                <button
                  type="button"
                  onClick={() => setShowNewFolderForm(false)}
                  aria-label="Cancel folder"
                  className="text-zinc-500 hover:text-zinc-300 cursor-pointer"
                >
                  <X className="size-3" />
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => setShowNewFolderForm(true)}
                className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-xl border border-dashed border-white/15 px-2.5 text-[11px] text-zinc-400 hover:border-white/30 hover:text-zinc-200 transition-colors"
              >
                <FolderPlus className="size-3" />
                <span>Folder</span>
              </button>
            )}
          </div>

          {/* Search, Skill Filter, Sort & Grid/List Toggle */}
          <div className="flex min-w-0 flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-zinc-500" />
              <input
                ref={searchInputRef}
                type="text"
                aria-label="Search notes"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Search title, content, tags, or folder… (Press /)"
                className="h-9 w-full min-w-0 rounded-xl border border-white/10 bg-[#111114] pl-9 pr-8 text-xs sm:text-[13px] text-zinc-100 placeholder:text-zinc-500 outline-none transition-colors focus:border-blue-400/50"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-200 cursor-pointer"
                >
                  <X className="size-3.5" />
                </button>
              )}
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {skills.length > 0 && (
                <Select value={selectedSkillId} onValueChange={v => v && setSelectedSkillId(v)}>
                  <SelectTrigger
                    aria-label="Filter by skill"
                    className="!h-9 max-w-[175px] rounded-xl border-white/10 bg-[#111114] px-3 text-xs text-zinc-200 hover:bg-white/[0.04] focus-visible:border-blue-400/50 focus-visible:ring-blue-400/20"
                  >
                    <SelectValue>
                      {val => {
                        if (!val || val === 'all') return 'All skills'
                        return skills.find(s => s.id === val)?.name ?? 'All skills'
                      }}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent align="end" className="border-white/12 bg-[#141416] text-zinc-100">
                    <SelectItem value="all">All skills</SelectItem>
                    {skills.map(s => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}

              <Select value={sortBy} onValueChange={v => v && handleSetSortBy(v as NoteSortOption)}>
                <SelectTrigger
                  aria-label="Sort notes"
                  className="!h-9 min-w-[152px] rounded-xl border-white/10 bg-[#111114] px-3 text-xs text-zinc-200 hover:bg-white/[0.04] focus-visible:border-blue-400/50 focus-visible:ring-blue-400/20"
                >
                  <SelectValue>
                    {val => SORT_LABELS[(val as NoteSortOption) || 'updated'] ?? 'Recently updated'}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent align="end" className="min-w-[170px] border-white/12 bg-[#141416] text-zinc-100">
                  <SelectItem value="updated">Recently updated</SelectItem>
                  <SelectItem value="newest">Newest created</SelectItem>
                  <SelectItem value="oldest">Oldest created</SelectItem>
                  <SelectItem value="title">Title A–Z</SelectItem>
                  <SelectItem value="custom">Custom order</SelectItem>
                </SelectContent>
              </Select>

              {/* View Toggle */}
              <div
                role="group"
                aria-label="View mode"
                className="inline-flex h-9 items-center rounded-xl border border-white/10 bg-[#111114] p-0.5"
              >
                {(
                  [
                    { id: 'grid', label: 'Grid view', icon: LayoutGrid },
                    { id: 'list', label: 'List view', icon: ListIcon },
                  ] as const
                ).map(item => {
                  const Icon = item.icon
                  const active = viewMode === item.id
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-label={item.label}
                      aria-pressed={active}
                      onClick={() => handleSetViewMode(item.id)}
                      className={cn(
                        'relative inline-flex h-7 w-8 cursor-pointer items-center justify-center rounded-lg transition-colors',
                        active ? 'text-white' : 'text-zinc-500 hover:text-zinc-200'
                      )}
                    >
                      {active && (
                        <motion.span
                          layoutId={reduceMotion ? undefined : 'notes-view-pill'}
                          transition={
                            reduceMotion
                              ? { duration: 0 }
                              : { type: 'spring', stiffness: 480, damping: 36 }
                          }
                          className="absolute inset-0 rounded-lg border border-blue-400/25 bg-blue-500/15"
                        />
                      )}
                      <Icon className="relative size-3.5" />
                    </button>
                  )
                })}
              </div>
            </div>
          </div>

          {/* Tags Strip */}
          {allTags.length > 0 && (
            <div className="flex min-w-0 items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none]">
              <Tag className="size-3.5 shrink-0 text-zinc-500 mr-0.5" />
              {selectedTag && (
                <button
                  type="button"
                  onClick={() => setSelectedTag(null)}
                  className="inline-flex h-6 shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 text-[11px] text-zinc-300 hover:bg-white/[0.08]"
                >
                  <X className="size-3" /> Clear
                </button>
              )}
              {allTags.map(({ tag, count }) => {
                const active = selectedTag === tag
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setSelectedTag(active ? null : tag)}
                    className={cn(
                      'inline-flex h-6 shrink-0 cursor-pointer items-center gap-1 rounded-lg border px-2 text-[11px] transition-colors',
                      active
                        ? 'border-blue-400/35 bg-blue-500/15 text-blue-200'
                        : 'border-white/[0.08] bg-[#111114] text-zinc-400 hover:border-white/15 hover:text-zinc-200'
                    )}
                  >
                    <span className="max-w-[120px] truncate">#{tag}</span>
                    <span className="text-[10px] text-zinc-500">{count}</span>
                  </button>
                )
              })}
            </div>
          )}
        </section>

        {/* Main Notes Area */}
        {notes.length === 0 ? (
          /* Workspace Empty State with Interactive Templates */
          <section className="rounded-2xl border border-white/10 bg-[#111114] p-5 sm:p-8">
            <div className="mx-auto max-w-2xl text-center">
              <div className="mx-auto mb-3 grid size-11 place-items-center rounded-xl border border-blue-400/20 bg-blue-500/10 text-blue-300">
                <FileText className="size-5" />
              </div>
              <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-white">
                Start your knowledge workspace
              </h2>
              <p className="mt-1.5 text-xs sm:text-sm text-zinc-400">
                Capture study breakdowns, checklists, and code snippets with slash commands and instant search.
              </p>
            </div>

            <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {NOTE_TEMPLATES.map(tpl => {
                const isTplExpanded =
                  activeSession?.mode === 'create' &&
                  activeSession.layoutId === `note-template-${tpl.id}`
                return isTplExpanded ? (
                  <div
                    key={tpl.id}
                    aria-hidden="true"
                    className="h-[104px] rounded-2xl border border-transparent opacity-0 pointer-events-none"
                  />
                ) : (
                  <motion.button
                    key={tpl.id}
                    type="button"
                    layoutId={reduceMotion ? undefined : `note-template-${tpl.id}`}
                    transition={
                      reduceMotion ? { duration: 0 } : { duration: 0.28, ease: CLOSE_EASE }
                    }
                    style={{ borderRadius: 16 }}
                    whileHover={reduceMotion ? undefined : { y: -2 }}
                    whileTap={reduceMotion ? undefined : { scale: 0.99 }}
                    onClick={e => openCreateEditor({ template: tpl, triggerEl: e.currentTarget })}
                    className="flex min-w-0 cursor-pointer flex-col items-start gap-1.5 rounded-2xl border border-white/10 bg-[#0c0c0f] p-4 text-left transition-colors hover:border-blue-400/35 hover:bg-[#131419]"
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-zinc-100">{tpl.name}</span>
                      <span className="rounded-md border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[10px] text-zinc-400">
                        {tpl.folder}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-400 line-clamp-2">{tpl.description}</p>
                  </motion.button>
                )
              })}
            </div>
          </section>
        ) : filteredAndSortedNotes.length === 0 ? (
          /* Filtered Empty State */
          <section className="rounded-2xl border border-dashed border-white/15 bg-[#111114]/60 p-8 text-center">
            <Search className="mx-auto mb-3 size-7 text-zinc-500" />
            <h2 className="text-base font-semibold text-zinc-100">No matching notes</h2>
            <p className="mt-1 text-xs sm:text-sm text-zinc-400">
              Try adjusting your search or folder filter, or spin up a new note directly.
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setSearchQuery('')
                  setSelectedTag(null)
                  setSelectedSkillId('all')
                  setCollectionFilter('all')
                }}
                className="rounded-xl border-white/10 bg-transparent text-xs text-zinc-200 hover:bg-white/[0.06]"
              >
                Clear filters
              </Button>
              {searchQuery.trim() && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => openCreateEditor({ prefillTitle: searchQuery.trim() })}
                  className="rounded-xl bg-blue-500 text-xs font-medium text-white hover:bg-blue-400"
                >
                  <Plus className="size-3.5 mr-1" />
                  Create &ldquo;{searchQuery.trim()}&rdquo;
                </Button>
              )}
            </div>
          </section>
        ) : (
          <div className="min-w-0 space-y-6">
            {shouldSplitPinned && pinnedNotes.length > 0 && (
              <section aria-label="Pinned notes" className="min-w-0 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  <Pin className="size-3.5 text-blue-400" />
                  <span>Pinned</span>
                </div>
                {viewMode === 'grid' ? renderGridCards(pinnedNotes) : renderListCards(pinnedNotes)}
              </section>
            )}

            {regularNotes.length > 0 && (
              <section aria-label="Notes list" className="min-w-0 space-y-2.5">
                {shouldSplitPinned && pinnedNotes.length > 0 && (
                  <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    <span>Recent</span>
                    <span className="text-[11px] font-normal normal-case text-zinc-500">
                      Drag cards or use actions to reorder
                    </span>
                  </div>
                )}
                {viewMode === 'grid' ? renderGridCards(regularNotes) : renderListCards(regularNotes)}
              </section>
            )}
          </div>
        )}
      </div>

      {/* Apple-inspired Morphing Note Editor Overlay */}
      <NoteEditorOverlay
        session={activeSession}
        skills={skills}
        availableFolders={availableFolders}
        isMobile={isMobile}
        onClose={closeEditor}
        onNoteCreated={handleNoteCreated}
        onNoteUpdated={handleNoteUpdated}
        onNoteDeleted={handleNoteDeleted}
        onAddFolder={handleAddFolder}
      />
    </LayoutGroup>
  )
}
