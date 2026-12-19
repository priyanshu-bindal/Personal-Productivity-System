'use client'

import { useState } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { createNote, updateNote } from '@/lib/actions'
import { useToast } from '@/components/ui/toast-provider'
import { TrafficLoader } from '@/components/ui/traffic-loader'
import { DEFAULT_NOTE_FOLDERS, normalizeTags, type NoteRecord, type NoteSkillSummary } from '@/lib/notes-types'
import { RichBlockEditor } from './RichBlockEditor'

interface NoteModalProps {
  isOpen: boolean
  onClose: () => void
  skills: NoteSkillSummary[]
}

interface NoteFormFieldsProps {
  idPrefix?: string
  editorKey: string
  title: string
  onTitleChange: (value: string) => void
  content: string
  onContentChange: (value: string) => void
  tags: string
  onTagsChange: (value: string) => void
  folder: string
  onFolderChange: (value: string) => void
  skillId: string
  onSkillIdChange: (value: string) => void
  skills: NoteSkillSummary[]
  autoFocusTitle?: boolean
}

function NoteFormFields({
  idPrefix = '',
  editorKey,
  title,
  onTitleChange,
  content,
  onContentChange,
  tags,
  onTagsChange,
  folder,
  onFolderChange,
  skillId,
  onSkillIdChange,
  skills,
  autoFocusTitle = false,
}: NoteFormFieldsProps) {
  const prefix = idPrefix ? `${idPrefix}-` : ''

  return (
    <>
      <div className="min-w-0 space-y-2">
        <Label htmlFor={`${prefix}title`}>Title</Label>
        <Input
          id={`${prefix}title`}
          value={title}
          onChange={e => onTitleChange(e.target.value)}
          placeholder="Note title…"
          required
          autoFocus={autoFocusTitle}
          className="w-full min-w-0 max-w-full"
        />
      </div>

      <div className="min-w-0 space-y-2">
        <Label>Content</Label>
        <div className="min-w-0 w-full max-w-full rounded-xl border border-white/10 bg-[#0c0c0f] p-2.5">
          <RichBlockEditor
            editorKey={editorKey}
            value={content}
            onChange={onContentChange}
            compact
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 min-w-0">
        <div className="min-w-0 space-y-1.5">
          <Label htmlFor={`${prefix}tags`}>Tags</Label>
          <Input
            id={`${prefix}tags`}
            value={tags}
            onChange={e => onTagsChange(e.target.value)}
            placeholder="e.g. react, hooks"
            className="w-full min-w-0 max-w-full"
          />
        </div>

        <div className="min-w-0 space-y-1.5">
          <Label htmlFor={`${prefix}folder`}>Folder</Label>
          <Select value={folder} onValueChange={v => onFolderChange(v || 'unfiled')}>
            <SelectTrigger id={`${prefix}folder`} className="w-full min-w-0 max-w-full">
              <SelectValue>
                {val => (!val || val === 'unfiled' ? 'Unfiled' : String(val))}
              </SelectValue>
            </SelectTrigger>
            <SelectContent className="border-white/12 bg-[#141416] text-zinc-100">
              <SelectItem value="unfiled">Unfiled</SelectItem>
              {DEFAULT_NOTE_FOLDERS.map(f => (
                <SelectItem key={f} value={f}>{f}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="min-w-0 space-y-1.5">
          <Label htmlFor={`${prefix}skill`}>Skill (Optional)</Label>
          <Select value={skillId} onValueChange={v => onSkillIdChange(v || 'none')}>
            <SelectTrigger id={`${prefix}skill`} className="w-full min-w-0 max-w-full">
              <SelectValue>
                {val => {
                  if (!val || val === 'none') return 'None'
                  return skills.find(s => s.id === val)?.name ?? 'None'
                }}
              </SelectValue>
            </SelectTrigger>
            <SelectContent className="border-white/12 bg-[#141416] text-zinc-100">
              <SelectItem value="none">None</SelectItem>
              {skills.map(s => (
                <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
    </>
  )
}

export function CreateNoteModal({ isOpen, onClose, skills }: NoteModalProps) {
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [tags, setTags] = useState('')
  const [folder, setFolder] = useState('unfiled')
  const [skillId, setSkillId] = useState<string>('none')
  const [editorResetCount, setEditorResetCount] = useState(0)
  const [isLoading, setIsLoading] = useState(false)
  const { success, error: showError } = useToast()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isLoading) return
    setIsLoading(true)

    try {
      await createNote({
        title,
        content,
        tags,
        folder: folder === 'unfiled' ? null : folder,
        skillId: skillId === 'none' ? null : skillId,
      })
      success('Note saved', title)
      setTitle('')
      setContent('')
      setTags('')
      setFolder('unfiled')
      setSkillId('none')
      setEditorResetCount(c => c + 1)
      onClose()
    } catch (err) {
      console.error(err)
      showError("Couldn't save note", 'Please try again.')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={open => !open && !isLoading && onClose()}>
      <DialogContent className="sm:max-w-[640px] max-h-[90vh] overflow-y-auto overflow-x-hidden">
        <DialogHeader>
          <DialogTitle>Create Note</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="min-w-0 w-full max-w-full space-y-4 py-4">
          <NoteFormFields
            editorKey={`quick-create-${editorResetCount}`}
            title={title}
            onTitleChange={setTitle}
            content={content}
            onContentChange={setContent}
            tags={tags}
            onTagsChange={setTags}
            folder={folder}
            onFolderChange={setFolder}
            skillId={skillId}
            onSkillIdChange={setSkillId}
            skills={skills}
            autoFocusTitle
          />
          <DialogFooter className="pt-4">
            <Button type="button" variant="outline" onClick={onClose} disabled={isLoading}>
              Cancel
            </Button>
            <Button type="submit" disabled={isLoading || (!title.trim() && !content.trim())} className="min-w-[110px]">
              {isLoading ? (
                <><TrafficLoader size="sm" className="mr-2" /> Saving...</>
              ) : (
                'Save Note'
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function EditNoteModalInner({
  note,
  onClose,
  skills,
}: {
  note: NoteRecord
  onClose: () => void
  skills: NoteSkillSummary[]
}) {
  const [title, setTitle] = useState(() => note.title)
  const [content, setContent] = useState(() => note.content)
  const [tags, setTags] = useState(() => normalizeTags(note.tags).join(', '))
  const [folder, setFolder] = useState(() => note.folder || 'unfiled')
  const [skillId, setSkillId] = useState<string>(() => note.skillId || 'none')
  const [isLoading, setIsLoading] = useState(false)
  const { success, error: showError } = useToast()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isLoading) return
    setIsLoading(true)

    try {
      await updateNote(note.id, {
        title,
        content,
        tags,
        folder: folder === 'unfiled' ? null : folder,
        skillId: skillId === 'none' ? null : skillId,
      })
      success('Note updated', title)
      onClose()
    } catch (err) {
      console.error(err)
      showError("Couldn't update note", 'Please try again.')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="min-w-0 w-full max-w-full space-y-4 py-4">
      <NoteFormFields
        idPrefix="edit"
        editorKey={`modal-edit-${note.id}`}
        title={title}
        onTitleChange={setTitle}
        content={content}
        onContentChange={setContent}
        tags={tags}
        onTagsChange={setTags}
        folder={folder}
        onFolderChange={setFolder}
        skillId={skillId}
        onSkillIdChange={setSkillId}
        skills={skills}
      />
      <DialogFooter className="pt-4">
        <Button type="button" variant="outline" onClick={onClose} disabled={isLoading}>
          Cancel
        </Button>
        <Button type="submit" disabled={isLoading || (!title.trim() && !content.trim())} className="min-w-[120px]">
          {isLoading ? (
            <><TrafficLoader size="sm" className="mr-2" /> Saving...</>
          ) : (
            'Save Changes'
          )}
        </Button>
      </DialogFooter>
    </form>
  )
}

export function EditNoteModal({
  note,
  isOpen,
  onClose,
  skills,
}: {
  note: NoteRecord | null
  isOpen: boolean
  onClose: () => void
  skills: NoteSkillSummary[]
}) {
  return (
    <Dialog open={isOpen} onOpenChange={open => !open && onClose()}>
      <DialogContent className="sm:max-w-[640px] max-h-[90vh] overflow-y-auto overflow-x-hidden">
        <DialogHeader>
          <DialogTitle>Edit Note</DialogTitle>
        </DialogHeader>
        {note && isOpen && (
          <EditNoteModalInner
            key={note.id}
            note={note}
            onClose={onClose}
            skills={skills}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}
