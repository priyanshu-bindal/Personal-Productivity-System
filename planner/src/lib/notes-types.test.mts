import assert from 'node:assert/strict'
import test from 'node:test'
import {
  NOTE_TEMPLATES,
  normalizeTags,
  parseMarkdownBlocks,
  serializeMarkdownBlocks,
  summarizeNoteContent,
} from './notes-types.ts'

test('parseMarkdownBlocks and serializeMarkdownBlocks round-trip all supported block types', () => {
  const sample = [
    '# Heading 1',
    '## Heading 2',
    '### Heading 3',
    'Regular paragraph with **bold** and `inline`.',
    '- [ ] Unchecked item',
    '- [x] Completed item',
    '- Bullet item',
    '1. First item',
    '2. Second item',
    '> Helpful quote',
    '---',
    '```ts',
    'const x = 42',
    'console.log(x)',
    '```',
  ].join('\n')

  const blocks = parseMarkdownBlocks(sample)
  assert.deepEqual(
    blocks.map(b => b.type),
    ['h1', 'h2', 'h3', 'paragraph', 'todo', 'todo', 'bullet', 'numbered', 'numbered', 'quote', 'divider', 'code']
  )
  assert.equal(blocks[4].checked, false)
  assert.equal(blocks[5].checked, true)
  assert.equal(blocks[11].language, 'ts')
  assert.equal(blocks[11].text, 'const x = 42\nconsole.log(x)')

  const serialized = serializeMarkdownBlocks(blocks)
  assert.equal(serialized, sample)
})

test('summarizeNoteContent extracts clean excerpt, checklist progress, and code presence', () => {
  const content = [
    '# Architecture',
    '- [x] Inspect schema',
    '- [ ] Build editor',
    '- [x] Verify build',
    '```bash',
    'npm run build',
    '```',
    'Check **docs** at https://example.com/very/long/path/without/spaces',
  ].join('\n')

  const summary = summarizeNoteContent(content)
  assert.equal(summary.checklistTotal, 3)
  assert.equal(summary.checklistDone, 2)
  assert.equal(summary.hasCode, true)
  assert.ok(summary.wordCount > 10)
  assert.ok(!summary.excerpt.includes('**'))
  assert.ok(summary.excerpt.includes('Architecture'))
})

test('normalizeTags deduplicates and trims string and array inputs', () => {
  assert.deepEqual(normalizeTags(' react, hooks, , react, nextjs '), ['react', 'hooks', 'nextjs'])
  assert.deepEqual(normalizeTags(['  ts ', 'ts', '', 'ui']), ['ts', 'ui'])
  assert.deepEqual(normalizeTags(null), [])
})

test('built-in templates parse cleanly and serialize idempotently', () => {
  for (const tpl of NOTE_TEMPLATES) {
    const blocks = parseMarkdownBlocks(tpl.content)
    assert.ok(blocks.length >= 3, `Template ${tpl.id} should contain multiple blocks`)
    const serialized = serializeMarkdownBlocks(blocks)
    const reparsed = serializeMarkdownBlocks(parseMarkdownBlocks(serialized))
    assert.equal(reparsed, serialized)
  }
})
