import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'

export function requestOptions(signal?: AbortSignal) {
  if (!signal) return {}
  const scopedFetch: typeof fetch = (input, init) => fetch(input, {
    ...init, signal: init?.signal ? AbortSignal.any([signal, init.signal]) : signal,
  })
  return { fetch: scopedFetch }
}

export async function createClient(signal?: AbortSignal) {
  const cookieStore = await cookies()

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || ''
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ''

  return createServerClient(
    supabaseUrl,
    supabaseAnonKey,
    {
      global: requestOptions(signal),
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            )
          } catch {
            // The `setAll` method was called from a Server Component.
            // This can be ignored if you have middleware refreshing
            // user sessions.
          }
        },
      },
    }
  )
}
