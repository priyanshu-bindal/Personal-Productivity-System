import 'server-only'
import { after } from 'next/server'
import { invalidateArea, readThrough } from './navigation-redis'

export const invalidateWorkspace = (userId: string) => invalidateArea(userId, 'workspace')

// Cache successful Supabase list responses, including empty lists.
export function workspaceList<T extends { data: unknown; error: unknown }>(
  userId: string, field: string, query: () => PromiseLike<T>,
) {
  return readThrough(
    after, userId, 'workspace:' + field, async () => await query(),
    result => !result.error && Array.isArray(result.data), 'workspace',
  )
}
