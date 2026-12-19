export interface NoteSkillSummary {
  id: string
  name: string
  category?: string | null
}

export interface NoteRecord {
  id: string
  user_id?: string
  title: string
  content: string
  tags: string[]
  skillId: string | null
  skill?: NoteSkillSummary | null
  isPinned: boolean
  isFavorite: boolean
  folder: string | null
  sortOrder: number | null
  created_at: string
  updated_at: string
}

export type NoteSortOption = 'updated' | 'newest' | 'oldest' | 'title' | 'custom'
export type NoteViewMode = 'grid' | 'list'
export type NoteCollectionFilter = 'all' | 'pinned' | 'favorites' | 'unfiled' | `folder:${string}`

export type BlockType =
  | 'paragraph'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'todo'
  | 'bullet'
  | 'numbered'
  | 'code'
  | 'quote'
  | 'divider'

export interface EditorBlock {
  id: string
  type: BlockType
  text: string
  checked?: boolean
  language?: string
}

export interface NoteTemplate {
  id: string
  name: string
  description: string
  folder: string
  tags: string[]
  title: string
  content: string
}

export const DEFAULT_NOTE_FOLDERS = ['Personal', 'Study', 'Work', 'Ideas'] as const

export const NOTE_TEMPLATES: readonly NoteTemplate[] = [
  {
    id: 'study-concept',
    name: 'Concept Breakdown',
    description: 'Distill a technical topic with examples and practice items.',
    folder: 'Study',
    tags: ['study', 'concepts'],
    title: 'Concept: ',
    content: [
      '## Core Idea',
      'Summarize the main principle in 2-3 clear sentences.',
      '',
      '## How It Works',
      '- Key mechanism or rule',
      '- Edge cases and tradeoffs',
      '',
      '## Example',
      '```ts',
      '// Add a minimal, concrete example',
      '```',
      '',
      '## Practice Checklist',
      '- [ ] Explain it without looking at notes',
      '- [ ] Build a small test or demo',
    ].join('\n'),
  },
  {
    id: 'daily-focus',
    name: 'Daily Focus & Plan',
    description: 'Capture top priorities, session notes, and daily wins.',
    folder: 'Personal',
    tags: ['daily', 'focus'],
    title: 'Daily Focus',
    content: [
      '## Top Priorities',
      '- [ ] Most important deep-work block',
      '- [ ] Secondary milestone',
      '- [ ] Quick wrap-up / review',
      '',
      '## Scratchpad',
      '> Keep distraction-free notes here while working.',
      '',
      '## End-of-Day Reflection',
      '- What moved forward today?',
    ].join('\n'),
  },
  {
    id: 'debug-log',
    name: 'Bug & Debug Log',
    description: 'Document root causes, fixes, and verification steps.',
    folder: 'Work',
    tags: ['debugging', 'engineering'],
    title: 'Debug: ',
    content: [
      '## Symptom',
      'Describe what broke and how to reproduce it.',
      '',
      '## Root Cause',
      'Identify the underlying state, CSS, or data issue.',
      '',
      '## Fix',
      '```ts',
      '// Key snippet or command',
      '```',
      '',
      '## Verification',
      '- [ ] Reproduce resolved locally',
      '- [ ] TypeScript & build checks pass',
    ].join('\n'),
  },
  {
    id: 'reading-notes',
    name: 'Reading Summary',
    description: 'Save takeaways, quotes, and actionable next steps.',
    folder: 'Ideas',
    tags: ['reading', 'summary'],
    title: 'Notes on ',
    content: [
      '## Key Takeaways',
      '1. Primary insight worth remembering',
      '2. Counter-intuitive or surprising point',
      '',
      '## Memorable Quote',
      '> Paste a short passage worth revisiting.',
      '',
      '## Action Items',
      '- [ ] Apply one idea this week',
    ].join('\n'),
  },
]

export function normalizeTags(tags: unknown): string[] {
  if (!tags) return []
  if (Array.isArray(tags)) {
    return Array.from(
      new Set(tags.map(t => String(t).trim()).filter(Boolean))
    )
  }
  if (typeof tags === 'string') {
    return Array.from(
      new Set(tags.split(',').map(t => t.trim()).filter(Boolean))
    )
  }
  return []
}

let blockCounter = 0
export function createBlockId(): string {
  blockCounter += 1
  return `blk_${Date.now().toString(36)}_${blockCounter.toString(36)}`
}

export function createEmptyBlock(type: BlockType = 'paragraph', text = ''): EditorBlock {
  return {
    id: createBlockId(),
    type,
    text,
    ...(type === 'todo' ? { checked: false } : {}),
    ...(type === 'code' ? { language: 'ts' } : {}),
  }
}

export function parseMarkdownBlocks(markdown: string): EditorBlock[] {
  const normalized = (markdown ?? '').replace(/\r\n/g, '\n')
  if (!normalized.trim()) {
    return [createEmptyBlock('paragraph', '')]
  }

  const lines = normalized.split('\n')
  const blocks: EditorBlock[] = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]

    // Fenced code block
    const fenceMatch = line.match(/^```([a-zA-Z0-9_-]*)\s*$/)
    if (fenceMatch) {
      const language = fenceMatch[1] || 'text'
      const codeLines: string[] = []
      i += 1
      while (i < lines.length && !lines[i].match(/^```\s*$/)) {
        codeLines.push(lines[i])
        i += 1
      }
      if (i < lines.length && lines[i].match(/^```\s*$/)) {
        i += 1
      }
      blocks.push({
        id: createBlockId(),
        type: 'code',
        text: codeLines.join('\n'),
        language,
      })
      continue
    }

    // Blank line: preserve explicit empty paragraph only when consecutive blank lines exist
    if (line.trim() === '') {
      i += 1
      continue
    }

    if (/^---+\s*$/.test(line.trim())) {
      blocks.push({ id: createBlockId(), type: 'divider', text: '' })
      i += 1
      continue
    }

    const h3 = line.match(/^###\s+(.*)$/)
    if (h3) {
      blocks.push({ id: createBlockId(), type: 'h3', text: h3[1] })
      i += 1
      continue
    }

    const h2 = line.match(/^##\s+(.*)$/)
    if (h2) {
      blocks.push({ id: createBlockId(), type: 'h2', text: h2[1] })
      i += 1
      continue
    }

    const h1 = line.match(/^#\s+(.*)$/)
    if (h1) {
      blocks.push({ id: createBlockId(), type: 'h1', text: h1[1] })
      i += 1
      continue
    }

    const todo = line.match(/^- \[([ xX])\]\s?(.*)$/)
    if (todo) {
      blocks.push({
        id: createBlockId(),
        type: 'todo',
        checked: todo[1].toLowerCase() === 'x',
        text: todo[2],
      })
      i += 1
      continue
    }

    const bullet = line.match(/^[-*]\s+(.*)$/)
    if (bullet) {
      blocks.push({ id: createBlockId(), type: 'bullet', text: bullet[1] })
      i += 1
      continue
    }

    const numbered = line.match(/^\d+\.\s+(.*)$/)
    if (numbered) {
      blocks.push({ id: createBlockId(), type: 'numbered', text: numbered[1] })
      i += 1
      continue
    }

    const quote = line.match(/^>\s?(.*)$/)
    if (quote) {
      blocks.push({ id: createBlockId(), type: 'quote', text: quote[1] })
      i += 1
      continue
    }

    blocks.push({ id: createBlockId(), type: 'paragraph', text: line })
    i += 1
  }

  return blocks.length > 0 ? blocks : [createEmptyBlock('paragraph', '')]
}

export function serializeMarkdownBlocks(blocks: EditorBlock[]): string {
  const lines: string[] = []
  let numberedIndex = 0

  for (let idx = 0; idx < blocks.length; idx++) {
    const block = blocks[idx]
    if (block.type !== 'numbered') {
      numberedIndex = 0
    }

    switch (block.type) {
      case 'h1':
        lines.push(`# ${block.text}`)
        break
      case 'h2':
        lines.push(`## ${block.text}`)
        break
      case 'h3':
        lines.push(`### ${block.text}`)
        break
      case 'todo':
        lines.push(`- [${block.checked ? 'x' : ' '}] ${block.text}`)
        break
      case 'bullet':
        lines.push(`- ${block.text}`)
        break
      case 'numbered':
        numberedIndex += 1
        lines.push(`${numberedIndex}. ${block.text}`)
        break
      case 'quote':
        lines.push(`> ${block.text}`)
        break
      case 'divider':
        lines.push('---')
        break
      case 'code': {
        const lang = (block.language || '').trim()
        lines.push(`\`\`\`${lang}`)
        lines.push(block.text)
        lines.push('```')
        break
      }
      case 'paragraph':
      default:
        lines.push(block.text)
        break
    }
  }

  return lines.join('\n').trimEnd()
}

export interface NotePreviewSummary {
  excerpt: string
  checklistTotal: number
  checklistDone: number
  hasCode: boolean
  wordCount: number
}

export function summarizeNoteContent(content: string): NotePreviewSummary {
  const blocks = parseMarkdownBlocks(content)
  let checklistTotal = 0
  let checklistDone = 0
  let hasCode = false
  const previewParts: string[] = []
  let words = 0

  for (const block of blocks) {
    if (block.text.trim()) {
      words += block.text.trim().split(/\s+/).length
    }
    if (block.type === 'todo') {
      checklistTotal += 1
      if (block.checked) checklistDone += 1
      if (block.text.trim() && previewParts.length < 4) {
        previewParts.push(`${block.checked ? '✓' : '○'} ${block.text.trim()}`)
      }
      continue
    }
    if (block.type === 'code') {
      hasCode = true
      if (block.text.trim() && previewParts.length < 3) {
        const firstLine = block.text.trim().split('\n')[0]
        if (firstLine) previewParts.push(firstLine)
      }
      continue
    }
    if (block.type === 'divider') continue

    const clean = block.text
      .replace(/\*\*(.*?)\*\*/g, '$1')
      .replace(/\*(.*?)\*/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
      .trim()

    if (clean && previewParts.length < 4) {
      previewParts.push(clean)
    }
  }

  return {
    excerpt: previewParts.join(' · ') || 'Empty note',
    checklistTotal,
    checklistDone,
    hasCode,
    wordCount: words,
  }
}

export function formatRelativeNoteTime(dateString?: string | null): string {
  if (!dateString) return 'Just now'
  const date = new Date(dateString)
  if (Number.isNaN(date.getTime())) return 'Just now'
  const diffMs = Date.now() - date.getTime()
  const diffSec = Math.max(0, Math.floor(diffMs / 1000))
  if (diffSec < 45) return 'Just now'
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr}h ago`
  const diffDay = Math.floor(diffHr / 24)
  if (diffDay < 7) return `${diffDay}d ago`
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}
