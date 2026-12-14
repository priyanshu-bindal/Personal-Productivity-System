import { Check, ChevronRight, Copy, KeyRound, MessageSquare, RefreshCw } from 'lucide-react'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'

function ProfileCover() {
  return (
    <svg aria-hidden="true" viewBox="0 0 360 116" preserveAspectRatio="none"
      className="h-16 w-full bg-[radial-gradient(ellipse_at_65%_100%,#285acb,#142e63_48%,#10182b_100%)] @min-[40rem]:h-28">
      <defs>
        <linearGradient id="profile-wave" x1="0" x2="1" y1="0" y2="0.2">
          <stop stopColor="#648aff" />
          <stop offset=".43" stopColor="#a6dbff" />
          <stop offset="1" stopColor="#5486ff" />
        </linearGradient>
      </defs>
      <g fill="none" stroke="url(#profile-wave)" strokeWidth=".8">
        {Array.from({ length: 34 }, (_, i) => (
          <path key={i} opacity={0.85 - i * 0.023}
            d={`M-12 ${38 + i * 2.6} C100 ${-16 + i * 1.2} 152 ${170 - i * 3.6} 270 ${61 + i * 1.4} Q328 ${5 + i * 3.8} 384 ${22 + i * 2}`} />
        ))}
      </g>
    </svg>
  )
}

type Props = {
  name: string
  email: string
  avatar: string
  chatId: string | null
  copied: boolean
  onCopy: () => void
  onRetry: () => void
  onChangePassword: () => void
}

export function ProfileCard({ name, email, avatar, chatId, copied, onCopy, onRetry, onChangePassword }: Props) {
  const display = name.trim() || email.split('@')[0] || 'Your profile'
  const initials = display.split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join('').toUpperCase()

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <section aria-label="Profile preview" className="flex flex-1 flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#111114]">
        <ProfileCover />
        <div className="flex flex-1 flex-col items-center justify-center px-5 pb-5 text-center">
          <Avatar className="-mt-8 size-16 bg-[#111114] ring-4 ring-[#111114] @min-[40rem]:-mt-16 @min-[40rem]:size-[88px]">
            {/^https:\/\//i.test(avatar) && <AvatarImage src={avatar} alt="" referrerPolicy="no-referrer" />}
            <AvatarFallback className="bg-linear-to-br from-[#314e87] to-[#162340] text-xl font-semibold tracking-tight text-blue-100 @min-[40rem]:text-2xl">
              {initials}
            </AvatarFallback>
          </Avatar>
          <h2 className="mt-3 @min-[40rem]:mt-5 max-w-full truncate text-xl font-semibold tracking-tight" title={display}>{display}</h2>
          <p className="mt-0.5 max-w-full truncate text-[13px] text-zinc-400" title={email}>{email}</p>
        </div>
        <div className="mx-5 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] py-4 @min-[40rem]:py-5">
          <div className="flex items-center gap-2 text-[13px] text-zinc-300">
            <MessageSquare aria-hidden className="size-4 text-blue-300" /> Chat ID
          </div>
          <div role="status">
            {chatId === null ? (
              <div className="h-8 w-24 rounded-lg bg-white/5 motion-safe:animate-pulse">
                <span className="sr-only">Loading Chat ID</span>
              </div>
            ) : chatId ? (
              <Button variant="outline" type="button" aria-label={copied ? 'Chat ID copied' : 'Copy Chat ID'} onClick={onCopy}
                className="cursor-pointer gap-2.5 font-mono text-[13px] tracking-wider">
                {chatId}
                {copied ? <Check className="text-emerald-400" /> : <Copy className="text-zinc-400" />}
              </Button>
            ) : (
              <Button variant="ghost" type="button" onClick={onRetry} className="cursor-pointer text-xs text-blue-300">
                <RefreshCw /> Retry
              </Button>
            )}
          </div>
          <p className="w-full text-xs leading-5 text-zinc-400">
            {chatId === '' ? 'Couldn’t load your Chat ID.' : 'Share this ID to start a direct chat.'}
          </p>
        </div>
      </section>
      <button type="button" onClick={onChangePassword}
        className="group flex w-full cursor-pointer items-center gap-3 rounded-2xl border border-white/10 bg-[#111114] px-5 py-4 text-sm font-medium transition-colors hover:border-white/20 hover:bg-white/[0.06] focus-visible:outline-blue-400">
        <KeyRound aria-hidden className="size-[18px] text-zinc-400 group-hover:text-blue-300" />
        Change password
        <ChevronRight aria-hidden className="ml-auto size-4 text-zinc-500 transition-transform motion-safe:group-hover:translate-x-0.5" />
      </button>
    </div>
  )
}
