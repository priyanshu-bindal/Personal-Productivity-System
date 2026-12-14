import { expenseCategories, expenseChatRange, type ExpenseCategory, type ExpenseChatPeriod } from './engine.ts'

type Topic = 'spending' | 'items' | 'budget' | 'goals' | 'analysis' | 'search'
export type Summary = {
  topic?: Topic
  period?: ExpenseChatPeriod
  relative?: string
  day?: string
  category?: ExpenseCategory
  term?: string
}

export function summarizeQuestion(previous: Summary, question: string): Summary {
  const q = question
    .toLowerCase()
    .replace(/[?!.,]+$/g, '')
    .trim()
  const period = /\blast month\b/.test(q)
    ? 'last_month'
    : /\bthis week\b/.test(q)
      ? 'this_week'
      : /\bthis month\b/.test(q)
        ? 'this_month'
        : undefined
  const relative = q.match(/\b(today|yesterday|last week|last \d{1,3} days?)\b/)?.[0]
  const dates = q.match(/\b\d{4}-\d{2}-\d{2}\b/g)
  const dateReply =
    !!dates && /^(?:(?:what about|how about|and|on|for|from) )?\d{4}-\d{2}-\d{2}(?: (?:to|through|and) \d{4}-\d{2}-\d{2})?$/.test(q)
  const category = expenseCategories.find((c) => q.split(/\W+/).includes(c))
  const follow =
    dateReply ||
    /^(and|what about|how about|same|why|compare|break it down|that one|just|only|instead|overall)\b/.test(q) ||
    q === relative ||
    q === category ||
    q === period?.replace('_', ' ') ||
    /^(last month|this month|this week) instead$/.test(q)
  const withoutPeriod = q
    .replace(/\b(this week|this month|last month|last week|yesterday|today|last \d+ days?)\b/g, '')
    .trim()
  const namedItem =
    withoutPeriod.match(/\b(?:spend|spent|spending|expenses?)\s+(?:on|at|for)\s+(.+)$/)?.[1] ??
    withoutPeriod.match(/^(?:find|search for|show me|what about|how about) (.+)/)?.[1] ??
    withoutPeriod.match(/^(?:how much (?:was|is) )?(?:my )?([\p{L} ]+?) (?:spending|expenses?)$/u)?.[1]
  const term = namedItem
    ?.replace(/^my /, '')
    .replace(/\b(?:from |on )?\d{4}-\d{2}-\d{2}.*$/, '')
    .trim()
  const search =
    term &&
    term !== category &&
    !/\b(same|that|it|my|total|all|overall|budgets?|expenses?|items?|goals?|spending|needs?|wants?|compare|analy[sz]e|why|show|breakdown|how|what)\b/.test(
      term,
    )
      ? term.slice(0, 80)
      : undefined
  const topic =
    /\b(analy[sz]\w*|why|habits?|patterns?|trends?|compare|versus|vs|more than|less than|cut back|save more|needs?|wants?|advice|reduce|suggest\w*|recommend\w*|prioriti[sz]e|trade.?offs?|breakdown|break it down|stay within|should i cut)\b/.test(
      q,
    )
      ? 'analysis'
      : /\bbudgets?\b/.test(q)
        ? 'budget'
        : /\b(goals?|savings)\b/.test(q)
          ? 'goals'
          : /\b(top|most expensive|biggest|largest)\b/.test(q)
            ? 'items'
            : search
              ? 'search'
              : /\b(spen[dt]\w*|expenses?|total)\b/.test(q)
                ? 'spending'
                : follow
                  ? previous.topic
                  : undefined
  const reset = /\b(overall|all categories|all expenses)\b/.test(q)
  const day = dates?.length === 1 && !/\bsince\b/.test(q) ? dates[0] : undefined
  return {
    topic: dateReply || reset || (category && previous.topic === 'search' && follow) ? 'spending' : topic,
    period: period ?? (follow && !relative && !dates ? previous.period : undefined),
    relative: relative ?? (follow && !period && !dates ? previous.relative : undefined),
    day: period || relative ? undefined : day ?? (follow && !dates ? previous.day : undefined),
    category: category ?? (follow && !search && !reset ? previous.category : undefined),
    term:
      search ?? (follow && !category && !reset && topic !== 'budget' && topic !== 'goals' ? previous.term : undefined),
  }
}

export type Lookup = { name: string; args: Record<string, unknown> }
export function routeQuestion(question: string, date: string, previous: Summary) {
  const q = question.toLowerCase()
  const summary = summarizeQuestion(previous, question)
  const { topic, category, term, period } = summary
  const calls: Lookup[] = []
  const result = (clarify?: string, complex = false) => ({ summary, calls, clarify, complex })
  if (/^(add|delete|edit|change|set|remove|update|create)\b/.test(q))
    return result('I can look up records. Please make changes in Money.')
  if (/\b(average|median|per day|cheapest|single|payment method|cash|upi|exclude|except|without)\b/.test(q))
    return result('I can check recorded totals by category or exact item name. Which one and what period should I use?')
  const categories = expenseCategories.filter((c) => q.split(/\W+/).includes(c))
  if (/\b(today|yesterday|last week|last \d+ days?)\b.*\b(today|yesterday|last week|last \d+ days?)\b/.test(q))
    return result()
  if (/\b(before|after)\b/.test(q)) return result('What are the first and last dates to include?')
  const months = 'january february march april may june july august september october november december'.split(' ')
  const named = q.match(
    /\b(january|february|march|april|may|june|july|august|september|october|november|december) (20\d\d)\b/g,
  )
  if (
    named?.length === 1 &&
    !period &&
    !summary.relative &&
    !term &&
    topic === 'spending' &&
    categories.length <= 1 &&
    !/\b(since|between|until|from)\b/.test(q)
  ) {
    const [month, year] = named[0].split(' ')
    const n = months.indexOf(month)
    const key = (m: number, d: number) => new Date(Date.UTC(Number(year), m, d)).toISOString().slice(0, 10)
    calls.push({ name: 'get_spending', args: { from: key(n, 1), to: key(n + 1, 0), category } })
    return result()
  }
  if (
    categories.length > 1 &&
    categories.length <= 4 &&
    period &&
    !/\b(today|yesterday|last week|since|before|after)\b|\d/.test(q) &&
    (topic === 'spending' || topic === 'analysis' || topic === 'search' || topic === 'budget')
  ) {
    if (topic === 'budget' && period !== 'this_month') return result('I can only check current monthly budgets.')
    for (const category of categories)
      calls.push(
        topic === 'budget'
          ? { name: 'get_budget_status', args: { category } }
          : { name: 'get_spending', args: { ...expenseChatRange(date, period), category } },
      )
    return result()
  }
  const dates = q.match(/\b\d{4}-\d{2}-\d{2}\b/g) ?? (summary.day ? [summary.day] : undefined)
  if (
    dates &&
    dates.length <= 2 &&
    categories.length <= 1 &&
    !period &&
    !summary.relative &&
    (topic === 'spending' || topic === 'search' || (topic === 'analysis' && dates.length === 1))
  ) {
    if (dates.some((day) => !Number.isFinite(Date.parse(day)) || new Date(day).toISOString().slice(0, 10) !== day))
      return result('That date is not a valid calendar date. Please use YYYY-MM-DD.')
    const from = dates[0],
      to = dates[1] ?? (/\bsince\b/.test(q) ? date : from)
    const days = (Date.parse(to) - Date.parse(from)) / 86400000
    if (days < 0 || days >= 366) return result('Choose an expense date range of up to one year.')
    calls.push(
      term || topic === 'analysis'
        ? { name: 'analyze', args: { from, to, category, term, question, compare: false } }
        : { name: 'get_spending', args: { from, to, category } },
    )
    return result()
  }
  if (
    (topic === 'spending' || topic === 'search' || topic === 'analysis') &&
    !period &&
    summary.relative &&
    categories.length <= 1 &&
    !/\b(or|since|between|before|after|compare|versus|vs)\b/.test(q)
  ) {
    const q = summary.relative
    const shift = (day: string, offset: number) =>
      new Date(Date.parse(day) + offset * 86400000).toISOString().slice(0, 10)
    const days = Number(q.match(/\blast (\d+) days?\b/)?.[1])
    const monday = expenseChatRange(date, 'this_week').from
    const range = /\blast week\b/.test(q)
      ? { from: shift(monday, -7), to: shift(monday, -1) }
      : /\byesterday\b/.test(q)
        ? { from: shift(date, -1), to: shift(date, -1) }
        : /\btoday\b/.test(q)
          ? { from: date, to: date }
          : days >= 1 && days <= 366
            ? { from: shift(date, 1 - days), to: date }
            : undefined
    if (range) {
      calls.push(
        term || topic === 'analysis'
          ? { name: 'analyze', args: { ...range, term, question, category, compare: false } }
          : { name: 'get_spending', args: { ...range, category } },
      )
      return result()
    }
  }
  if (/\b(balance in my account|account balance|income|salary)\b/.test(q))
    return result('I only have recorded expenses, category budgets and savings goals. Which would you like to check?')
  if (
    /\b(yesterday|today|last week|year|days?|weeks|months|since|between|before|after|january|february|march|april|may|june|july|august|september|october|november|december)\b|\d/.test(
      q,
    ) ||
    categories.length > 1
  )
    return result()
  if (topic === 'goals') calls.push({ name: 'get_goal_progress', args: {} })
  else if (topic === 'budget') {
    if (period && period !== 'this_month')
      return result('I can check current monthly budgets. Would you like those or spending for another period?')
    calls.push({ name: 'get_budget_status', args: category ? { category } : {} })
  } else if (topic) {
    if (!period && topic !== 'analysis')
      return result('Which period should I check, this week, this month or last month?')
    const window = period ?? 'this_month'
    const range = expenseChatRange(date, window)
    if (topic === 'items') calls.push({ name: 'get_top_items', args: { period: window, category } })
    else if (term || topic === 'analysis') {
      const compare =
        /\b(compare|versus|vs|change|more than|less than)\b/.test(q) ||
        (window === 'this_month' && /\b(why|trend|increase|decrease)\b/.test(q))
      if (compare && window === 'this_week') return result()
      calls.push({
        name: 'analyze',
        args: { ...expenseChatRange(date, compare ? 'this_month' : window), category, term, compare, question },
      })
      if (/\bbudgets?\b/.test(q)) calls.push({ name: 'get_budget_status', args: { category } })
      if (/\b(goals?|sav\w*)\b/.test(q)) calls.push({ name: 'get_goal_progress', args: {} })
      const reasoning =
        /\b(why|prioriti[sz]e|recommend\w*|suggest\w*|advice|reduce|cut back|save more|trade.?offs?|should|stay within)\b/.test(q)
      return result(undefined, topic === 'analysis' && reasoning && !term)
    } else calls.push({ name: 'get_spending', args: { ...range, category } })
  }
  return result()
}
