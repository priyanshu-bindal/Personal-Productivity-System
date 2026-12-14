import { createClient as createBearerClient } from '@supabase/supabase-js'
import { createClient } from './server'

export async function getExpenseSession(request: Request) {
  const authorization = request.headers.get('authorization')
  const bearer = authorization?.match(/^Bearer\s+(\S+)$/i)?.[1]
  if (authorization && !bearer) return null

  const db = bearer
    ? createBearerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
        global: { headers: { Authorization: `Bearer ${bearer}` } },
        auth: { autoRefreshToken: false, persistSession: false },
      })
    : await createClient()
  const { data: { user } } = await db.auth.getUser(bearer)
  return user ? { db, user } : null
}

