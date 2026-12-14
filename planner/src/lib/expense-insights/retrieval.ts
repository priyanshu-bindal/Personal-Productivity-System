import { createHash } from 'node:crypto'
import {
  classify,
  normalize,
  rupees,
  spendingFacts,
  type Expense,
  type ExpenseCategory,
  type ItemMemory,
} from './engine.ts'

// Sparse concept vectors. Exact words carry more weight than related concepts.
const concepts = [
  'commute ride transport bus metro taxi cab uber ola auto train petrol fuel',
  'groceries grocery milk bread vegetables fruit rice supermarket',
  'dining restaurant lunch dinner breakfast takeaway delivery swiggy zomato',
  'cafe coffee latte espresso cappuccino mocha starbucks',
  'tea chai',
  'medical doctor health medicine pharmacy hospital',
  'recurring subscription subscriptions netflix spotify streaming',
  'education tuition books school college',
  'want wants optional discretionary treats',
  'need needs essential essentials necessary',
]
const stop = new Set(
  'i my the a an this last month week and or on much how what why spent spend spending expenses for me about did was is to of in compare show find'.split(
    ' ',
  ),
)
function embed(text: string) {
  const vector = new Map<string, number>()
  for (const word of normalize(text).split(' ')) {
    if (!word || stop.has(word)) continue
    vector.set(word, 1)
    concepts.forEach((group, i) => {
      if (group.split(' ').includes(word)) vector.set('#' + i, 0.9)
    })
  }
  const length = Math.hypot(...vector.values()) || 1
  for (const [word, weight] of vector) vector.set(word, weight / length)
  return vector
}

export function similarityThreshold() {
  const value = Number(process.env.EXPENSE_SIMILARITY)
  return value >= 0.01 && value <= 1 ? value : 0.21
}

export type RecordRow = Expense & { note?: string | null; similarity?: number }
export function vectorIndex(capacity = 4096) {
  const cache = new Map<string, { hash: string; vector: ReturnType<typeof embed> }>()
  return (owner: string, id: string, content: string) => {
    const key = JSON.stringify([owner, id])
    const hash = createHash('sha256').update(content).digest('hex')
    const old = cache.get(key)
    const entry = old?.hash === hash ? old : { hash, vector: embed(content) }
    cache.delete(key)
    cache.set(key, entry)
    if (cache.size > capacity) cache.delete(cache.keys().next().value!)
    return entry.vector
  }
}
const index = vectorIndex()
const paise = (rows: Expense[]) => rows.reduce((sum, row) => sum + Math.round(Number(row.amount) * 100), 0)

export function analyze(
  owner: string,
  rows: RecordRow[],
  memories: ItemMemory[],
  args: { from: string; to: string; category?: ExpenseCategory; term?: string; question: string },
  prior?: { from: string; to: string; rows: RecordRow[] },
) {
  const { from, to, category, term, question } = args
  const query = embed((term || question).slice(0, 512))
  const totals = new Map<string, number>()
  const discretionary = new Map<string, { name: string; count: number; amount: number }>()
  const minimum = similarityThreshold()
  const matches = []
  const exact: RecordRow[] = []
  for (const row of rows) {
    const { kind, muted } = classify(row.description, memories, row)
    const label = kind ?? 'unclassified'
    totals.set(label, (totals.get(label) ?? 0) + paise([row]))
    if (term && normalize(term) && normalize(row.description) === normalize(term)) exact.push(row)
    if (muted) continue
    if (kind === 'want') {
      const key = normalize(row.description)
      const group = discretionary.get(key) ?? { name: row.description.slice(0, 60), count: 0, amount: 0 }
      group.count++
      group.amount += paise([row])
      discretionary.set(key, group)
    }
    if (!query.size) continue
    let score = row.similarity
    if (score === undefined) {
      const vector = index(owner, row.id, [row.description, row.note?.slice(0, 512)].join(' '))
      score = 0
      for (const [key, weight] of query) score += weight * (vector.get(key) ?? 0)
    }
    // Apply mutable preferences at read time, without reindexing descriptions.
    if (!term && (label === 'want' || label === 'need')) {
      score = Math.max(score, query.get(label === 'want' ? '#8' : '#9') ?? 0)
    }
    if (score >= minimum) matches.push({ score, row, label })
  }
  const k = Math.min(5, Math.ceil(Math.sqrt(matches.length)))
  const examples = matches
    .sort((a, b) => b.score - a.score || b.row.expense_date.localeCompare(a.row.expense_date))
    .slice(0, k)
    .map(
      ({ row, label }) =>
        'Related record ' +
        row.expense_date +
        ' · ' +
        JSON.stringify(row.description.slice(0, 80)) +
        ' · ' +
        rupees(Number(row.amount)) +
        ' (' +
        label +
        ')',
    )
  if (term) {
    const facts = exact.length
      ? ['Exact description ' + JSON.stringify(term) + ' · ' + spendingFacts(exact, from, to)[0]]
      : ['No exact description match from ' + from + ' to ' + to + '. Which item name should I use?']
    if (prior) {
      const past = prior.rows.filter((row) => normalize(term) && normalize(row.description) === normalize(term))
      facts.push('Exact description ' + JSON.stringify(term) + ' · ' + spendingFacts(past, prior.from, prior.to)[0])
    }
    return [...facts, ...examples]
  }
  const [total, ...categories] = spendingFacts(rows, from, to, category)
  const facts = [total]
  if (prior) {
    facts.push(spendingFacts(prior.rows, prior.from, prior.to, category)[0])
    if (rows.length && prior.rows.length) {
      const change = paise(rows) - paise(prior.rows)
      facts.push(
        'Month to date versus the full previous month: ' +
          (change === 0 ? 'no change.' : rupees(Math.abs(change) / 100) + (change > 0 ? ' more.' : ' less.')),
      )
      // Derive historical insights from live records so cached prose can never supply stale totals.
      const changes = new Map<string, number>()
      for (const [list, sign] of [
        [rows, 1],
        [prior.rows, -1],
      ] as const) {
        for (const row of list) changes.set(row.category, (changes.get(row.category) ?? 0) + sign * paise([row]))
      }
      const drivers = [...changes]
        .filter(([, delta]) => delta !== 0)
        .map(([name, delta]) => {
          const history = name + (delta > 0 ? ' increase higher more' : ' decrease lower less')
          const vector = index(owner, 'history:' + from + ':' + name, history)
          let similarity = 0
          for (const [key, weight] of query) similarity += weight * (vector.get(key) ?? 0)
          return { name, delta, score: similarity >= minimum ? similarity : 0 }
        })
        .sort((a, b) => b.score - a.score || Math.abs(b.delta) - Math.abs(a.delta))
      for (const { name, delta } of drivers.slice(0, 2))
        facts.push(
          name +
            ': ' +
            rupees(Math.abs(delta) / 100) +
            (delta > 0 ? ' more' : ' less') +
            ' so far than in the full previous month.',
        )
    } else facts.push('One period has no records, so there is too little information to infer a trend.')
  }
  if (!rows.length) return facts
  facts.push(
    'Classification for ' +
      from +
      ' to ' +
      to +
      ' · ' +
      Array.from(totals, ([kind, value]) => kind + ' ' + rupees(value / 100)).join(', '),
  )
  const wants = totals.get('want')
  const repeat = [...discretionary.values()].filter((x) => x.count > 1).sort((a, b) => b.amount - a.amount)[0]
  if (repeat)
    facts.push(
      'You logged ' +
        repeat.count +
        ' purchases of ' +
        JSON.stringify(repeat.name) +
        ' marked as wants, totaling ' +
        rupees(repeat.amount / 100) +
        '. If one fits less well with your priorities, skipping a similar purchase could free about ' +
        rupees(Math.round(repeat.amount / repeat.count) / 100) +
        ' at the average price.',
    )
  else if (wants)
    facts.push(
      'If you want to make room for savings, review the ' +
        rupees(wants / 100) +
        ' marked as wants first. Keep the purchases that matter to you.',
    )
  return [...facts, ...examples, ...categories.slice(0, 3)]
}
