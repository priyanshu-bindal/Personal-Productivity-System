import { createClient as createBearerClient } from '@supabase/supabase-js'
import { createClient, requestOptions } from './server'

export async function getExpenseSession(request: Request, signal?: AbortSignal) {
  const authorization = request.headers.get('authorization')
  const bearer = authorization?.match(/^Bearer\s+(\S+)$/i)?.[1]
  if (authorization && !bearer) return null

  const db = bearer
    ? createBearerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
        global: { ...requestOptions(signal), headers: { Authorization: `Bearer ${bearer}` } },
        auth: { autoRefreshToken: false, persistSession: false },
      })
    : await createClient(signal)
  const { data: { user }, error } = await db.auth.getUser(bearer)
  if (signal && error && (error.status === 429 || (error.status ?? 0) >= 500 || error.name === 'AuthRetryableFetchError')) throw error
  return user ? { db, user } : null
}

