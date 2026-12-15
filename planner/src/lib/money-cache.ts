import 'server-only'
import { after } from 'next/server'
import { invalidateArea, readThrough } from './navigation-redis'

export const invalidateMoney = (userId: string) => invalidateArea(userId, 'money')

// Don't make the first page render wait for Redis to store a miss.
export function cachedMoney<T>(
  userId: string, field: string, load: () => Promise<T>, complete: (value: T) => boolean,
) {
  return readThrough(after, userId, field, load, complete)
}
