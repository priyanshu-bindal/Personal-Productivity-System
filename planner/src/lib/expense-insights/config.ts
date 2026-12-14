export const thresholds = {
  repeat: 3,
  spike: 2,
  budgetFractions: [0.8, 1],
  fuzzyMinLength: 6,
  dailyCap: 30,
  timeoutMs: 8000,
  maxTokens: 150,
  chatMaxTokens: 300,
  chatTimeoutMs: 15_000,
  itemLength: 80,
  recentItems: 12,
  model: 'gpt-6-luna',
} as const
