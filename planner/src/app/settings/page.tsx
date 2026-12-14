import { getUserProfile } from '@/lib/settings-actions'
import { SettingsClient } from '@/components/settings/SettingsClient'
import { getCurrentUser } from '@/lib/auth'
import { redirect } from 'next/navigation'

export const metadata = {
  title: 'Settings | FocusFlow',
  description: 'Manage your profile, practice sessions, reminders, and account data.'
}

export default async function SettingsPage() {
  const user = await getCurrentUser()

  if (!user) {
    redirect('/auth/signin')
  }

  const profile = await getUserProfile()

  if (!profile) {
    redirect('/auth/signin')
  }

  return (
    <div className="@container mx-auto w-full min-w-0 max-w-6xl px-4 pt-6 pb-10 sm:px-8 md:pt-10 lg:px-10">
      <SettingsClient initialProfile={profile} />
    </div>
  )
}
