'use client'

import React, { useMemo, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import {
  ArrowDown,
  ArrowUp,
  CheckSquare,
  Code2,
  Copy,
  Folder,
  GripVertical,
  MoreHorizontal,
  Pin,
  Star,
  Trash2,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  formatRelativeNoteTime,
  summarizeNoteContent,
  type NoteRecord,
  type NoteViewMode,
} from '@/lib/notes-types'

interface NoteCardProps {
  note: NoteRecord
  viewMode: NoteViewMode
  isExpanded: boolean
  isExitingToThisCard: boolean
  onExitAnimationDone?: (noteId: string) => void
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
  onDragStartNote?: (noteId: string) => void
  onDragOverNote?: (noteId: string) => void
  onDropOnNote?: (targetNoteId: string) => void
  isDragTarget?: boolean
  dragControls?: { start: (event: React.PointerEvent) => void }
  registerCardRef: (noteId: string, el: HTMLElement | null) => void
}

const CLOSE_EASE: [number, number, number, number] = [0.42, 0, 0.58, 1]

export const NoteCard = React.memo(function NoteCard({
  note,
  viewMode,
  isExpanded,
  isExitingToThisCard,
  onExitAnimationDone,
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
  onDragStartNote,
  onDragOverNote,
  onDropOnNote,
  isDragTarget = false,
  dragControls,
  registerCardRef,
}: NoteCardProps) {
  const reduceMotion = useReducedMotion() ?? false
  const [menuOpen, setMenuOpen] = useState(false)

  const summary = useMemo(() => summarizeNoteContent(note.content), [note.content])
  const relativeTime = useMemo(() => formatRelativeNoteTime(note.updated_at || note.created_at), [note.updated_at, note.created_at])

  const visibleTags = note.tags.slice(0, viewMode === 'list' ? 4 : 3)
  const extraTagCount = Math.max(0, note.tags.length - visibleTags.length)

  const cardInner = (
    <div
      className={cn(
        'relative flex min-w-0 w-full max-w-full flex-col justify-between transition-colors',
        viewMode === 'list' ? 'gap-2 px-4 py-3.5 sm:flex-row sm:items-center sm:gap-4' : 'h-full gap-3 p-4'
      )}
    >
      {/* Main Info */}
      <div className={cn('min-w-0 flex-1', viewMode === 'list' ? 'space-y-1' : 'space-y-2.5')}>
        {/* Top Metadata Row */}
        <div className="flex min-w-0 items-center justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            {dragControls && (
              <button
                type="button"
                aria-label="Drag to reorder"
                onPointerDown={e => {
                  e.stopPropagation()
                  dragControls.start(e)
                }}
                onClick={e => e.stopPropagation()}
                className="inline-flex size-6 shrink-0 cursor-grab items-center justify-center rounded-md text-zinc-500 hover:bg-white/[0.06] hover:text-zinc-200 active:cursor-grabbing"
              >
                <GripVertical className="size-3.5" />
              </button>
            )}
            {note.isPinned && (
              <span
                title="Pinned"
                className="inline-flex shrink-0 items-center gap-1 rounded-md border border-blue-400/25 bg-blue-500/12 px-1.5 py-0.5 text-[10px] font-medium text-blue-300"
              >
                <Pin className="size-2.5 fill-current" />
                <span className="hidden sm:inline">Pinned</span>
              </span>
            )}
            {note.folder && (
              <span className="inline-flex min-w-0 max-w-[120px] items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[10px] font-medium text-zinc-300">
                <Folder className="size-2.5 shrink-0 text-zinc-400" />
                <span className="truncate">{note.folder}</span>
              </span>
            )}
            {note.skill?.name && (
              <span className="inline-flex min-w-0 max-w-[130px] items-center rounded-md border border-emerald-400/20 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                <span className="truncate">{note.skill.name}</span>
              </span>
            )}
          </div>

          {/* Quick Actions (kept compact & accessible) */}
          <div
            className={cn(
              'flex shrink-0 items-center gap-0.5 transition-opacity',
              menuOpen || note.isPinned || note.isFavorite
                ? 'opacity-100'
                : 'opacity-100 md:opacity-0 md:group-hover/card:opacity-100 md:group-focus-within/card:opacity-100'
            )}
            onClick={e => e.stopPropagation()}
          >
            <button
              type="button"
              aria-label={note.isPinned ? 'Unpin note' : 'Pin note'}
              title={note.isPinned ? 'Unpin' : 'Pin'}
              onClick={() => onTogglePin(note)}
              className={cn(
                'inline-flex size-7 items-center justify-center rounded-lg transition-colors cursor-pointer',
                note.isPinned
                  ? 'text-blue-300 hover:bg-blue-500/15'
                  : 'text-zinc-500 hover:bg-white/[0.06] hover:text-zinc-200'
              )}
            >
              <Pin className={cn('size-3.5', note.isPinned && 'fill-current')} />
            </button>

            <button
              type="button"
              aria-label={note.isFavorite ? 'Remove from favorites' : 'Favorite note'}
              title={note.isFavorite ? 'Favorited' : 'Favorite'}
              onClick={() => onToggleFavorite(note)}
              className={cn(
                'inline-flex size-7 items-center justify-center rounded-lg transition-colors cursor-pointer',
                note.isFavorite
                  ? 'text-amber-300 hover:bg-amber-500/15'
                  : 'text-zinc-500 hover:bg-white/[0.06] hover:text-zinc-200'
              )}
            >
              <Star className={cn('size-3.5', note.isFavorite && 'fill-current')} />
            </button>

            <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
              <DropdownMenuTrigger
                aria-label="Note actions"
                className="inline-flex size-7 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100 transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-blue-400/50"
              >
                <MoreHorizontal className="size-3.5" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuItem onClick={() => onTogglePin(note)}>
                  <Pin className="size-3.5 mr-2" />
                  {note.isPinned ? 'Unpin note' : 'Pin note'}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => onToggleFavorite(note)}>
                  <Star className="size-3.5 mr-2" />
                  {note.isFavorite ? 'Unfavorite' : 'Add to favorites'}
                </DropdownMenuItem>
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger>
                    <Folder className="size-3.5 mr-2" />
                    Move to folder
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent className="w-40">
                    <DropdownMenuItem onClick={() => onAssignFolder(note, null)}>
                      Unfiled {note.folder === null ? '✓' : ''}
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    {availableFolders.map(folderName => (
                      <DropdownMenuItem
                        key={folderName}
                        onClick={() => onAssignFolder(note, folderName)}
                      >
                        <span className="truncate flex-1">{folderName}</span>
                        {note.folder === folderName && <span className="ml-2 text-blue-400">✓</span>}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
                <DropdownMenuSeparator />
                {canMoveUp && (
                  <DropdownMenuItem onClick={() => onMoveStep(note.id, 'up')}>
                    <ArrowUp className="size-3.5 mr-2" />
                    Move earlier
                  </DropdownMenuItem>
                )}
                {canMoveDown && (
                  <DropdownMenuItem onClick={() => onMoveStep(note.id, 'down')}>
                    <ArrowDown className="size-3.5 mr-2" />
                    Move later
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onClick={() => onDuplicate(note)}>
                  <Copy className="size-3.5 mr-2" />
                  Duplicate note
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-rose-400 focus:bg-rose-500/10 focus:text-rose-300"
                  onClick={() => onDelete(note)}
                >
                  <Trash2 className="size-3.5 mr-2" />
                  Delete note
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {/* Title */}
        <h3 className="min-w-0 truncate text-[15px] sm:text-base font-semibold tracking-tight text-zinc-100">
          {note.title || 'Untitled Note'}
        </h3>

        {/* Content Preview */}
        <p
          className={cn(
            'min-w-0 w-full text-xs sm:text-[13px] leading-relaxed text-zinc-400 break-words [overflow-wrap:anywhere]',
            viewMode === 'list' ? 'line-clamp-1' : 'line-clamp-3'
          )}
        >
          {summary.excerpt}
        </p>
      </div>

      {/* Footer Meta: Checklist / Code / Tags / Timestamp */}
      <div
        className={cn(
          'flex min-w-0 flex-wrap items-center justify-between gap-2',
          viewMode === 'list'
            ? 'shrink-0 sm:max-w-[260px] sm:flex-col sm:items-end sm:gap-1.5'
            : 'border-t border-white/[0.06] pt-2.5'
        )}
      >
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          {summary.checklistTotal > 0 && (
            <span className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.03] px-1.5 py-0.5 text-[10px] font-medium text-zinc-300">
              <CheckSquare className="size-2.5 text-blue-400" />
              {summary.checklistDone}/{summary.checklistTotal}
            </span>
          )}
          {summary.hasCode && (
            <span className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.03] px-1.5 py-0.5 text-[10px] font-mono text-zinc-400">
              <Code2 className="size-2.5 text-blue-400" />
              code
            </span>
          )}
          {visibleTags.map(tag => (
            <Badge
              key={tag}
              variant="secondary"
              className="h-4 max-w-[110px] truncate rounded-md border border-white/[0.07] bg-white/[0.04] px-1.5 py-0 text-[10px] font-normal text-zinc-300"
            >
              #{tag}
            </Badge>
          ))}
          {extraTagCount > 0 && (
            <span className="text-[10px] text-zinc-500">+{extraTagCount}</span>
          )}
        </div>

        <time
          dateTime={note.updated_at || note.created_at}
          title={new Date(note.updated_at || note.created_at).toLocaleString()}
          className="shrink-0 text-[11px] text-zinc-500"
        >
          {relativeTime}
        </time>
      </div>
    </div>
  )

  if (isExpanded) {
    return (
      <div
        aria-hidden="true"
        className={cn(
          'min-w-0 w-full max-w-full rounded-2xl border border-transparent opacity-0 pointer-events-none select-none',
          viewMode === 'grid' && 'h-full'
        )}
      >
        {cardInner}
      </div>
    )
  }

  return (
    <div
      draggable={viewMode === 'grid' && Boolean(onDragStartNote)}
      onDragStart={e => {
        if (viewMode !== 'grid') return
        e.dataTransfer.effectAllowed = 'move'
        e.dataTransfer.setData('text/plain', note.id)
        onDragStartNote?.(note.id)
      }}
      onDragOver={e => {
        if (viewMode !== 'grid') return
        e.preventDefault()
        onDragOverNote?.(note.id)
      }}
      onDrop={e => {
        if (viewMode !== 'grid') return
        e.preventDefault()
        onDropOnNote?.(note.id)
      }}
      className={cn('min-w-0 w-full max-w-full', viewMode === 'grid' && 'h-full')}
    >
      <motion.div
        ref={el => registerCardRef(note.id, el)}
        layoutId={reduceMotion ? undefined : `note-card-${note.id}`}
        layout={reduceMotion ? false : 'position'}
        transition={
          reduceMotion
            ? { duration: 0 }
            : {
                layout: isExitingToThisCard
                  ? { duration: 0.28, ease: CLOSE_EASE }
                  : { type: 'spring', stiffness: 420, damping: 34 },
              }
        }
        onLayoutAnimationComplete={() => {
          if (isExitingToThisCard) {
            onExitAnimationDone?.(note.id)
          }
        }}
        style={{
          borderRadius: 16,
          zIndex: isExitingToThisCard ? 75 : undefined,
        }}
        whileHover={reduceMotion ? undefined : { y: -2 }}
        whileTap={reduceMotion ? undefined : { scale: 0.992 }}
        role="button"
        tabIndex={0}
        aria-label={`Open note: ${note.title || 'Untitled Note'}`}
        onClick={e => onOpen(note, e.currentTarget)}
        onKeyDown={e => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            onOpen(note, e.currentTarget)
          }
        }}
        className={cn(
          'group/card relative min-w-0 w-full max-w-full cursor-pointer rounded-2xl border bg-[#111114] shadow-[inset_0_1px_0_#ffffff04] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-blue-400/60',
          viewMode === 'grid' && 'h-full',
          note.isPinned
            ? 'border-blue-400/20 hover:border-blue-400/35'
            : 'border-white/10 hover:border-white/20',
          isDragTarget && 'ring-2 ring-blue-400/60 border-blue-400/50'
        )}
      >
        {cardInner}
      </motion.div>
    </div>
  )
})
