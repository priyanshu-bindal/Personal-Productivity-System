'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import {
  AlertTriangle, ArrowUpRight, Bell, CalendarDays, Check, Clock3, Download, FileJson,
  KeyRound, Link2, LoaderCircle, LockKeyhole, LogOut, Mail, ShieldCheck, Trash2, UserRound,
  type LucideIcon,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { useToast } from '@/components/ui/toast-provider'
import { QuickAdd } from '@/components/QuickAdd'
import { ProfileCard } from './ProfileCard'
import { SettingsTabs, type SettingsSection } from './SettingsTabs'
import { cn } from '@/lib/utils'
import {
  updateProfile, updatePreferences, changePassword, exportUserData, deleteAccountData,
} from '@/lib/settings-actions'
import { signout } from '@/app/auth/actions'
import { useRouter } from 'next/navigation'
import { ensureFirebaseAuth } from '@/lib/firebase/authBridge'
import { ensureUserChatId } from '@/lib/firebase/chatService'

const panel = 'min-w-0 rounded-2xl border border-white/10 bg-[#111114] shadow-[inset_0_1px_0_#ffffff04]'
const inset = 'p-5 @min-[48rem]:p-7'
const field = 'h-11 rounded-xl border-white/10 bg-[#0c0c0f] dark:bg-[#0c0c0f] px-3.5 placeholder:text-zinc-600 focus-visible:border-blue-400/60 focus-visible:ring-blue-400/10'
const primary = 'h-10 cursor-pointer rounded-xl bg-white px-5 text-[13px] font-semibold text-zinc-950 hover:bg-blue-50 disabled:opacity-65'
const secondary = 'h-10 cursor-pointer rounded-xl px-4 text-[13px]'
const row = 'flex flex-col gap-4 @min-[36rem]:flex-row @min-[36rem]:items-center @min-[36rem]:justify-between'
const dialog = 'max-h-[90dvh] overflow-y-auto rounded-2xl bg-[#141416] p-6 sm:max-w-md'
const spinner = <LoaderCircle aria-hidden className="motion-safe:animate-spin" />

function Heading({ icon: Icon, title, description, danger }: {
  icon: LucideIcon
  title: string
  description: string
  danger?: boolean
}) {
  return (
    <div className="flex items-start gap-3.5">
      <div className={cn('grid size-10 shrink-0 place-items-center rounded-xl border',
        danger ? 'border-rose-400/15 bg-rose-400/10 text-rose-300' : 'border-blue-400/15 bg-blue-400/10 text-blue-300')}>
        <Icon aria-hidden className="size-5" strokeWidth={1.75} />
      </div>
      <div>
        <h2 className="text-lg leading-6 font-semibold tracking-tight">{title}</h2>
        <p className="mt-1 text-[13px] leading-5 text-zinc-400">{description}</p>
      </div>
    </div>
  )
}

function SaveBar({ saving, changed, reset }: { saving: boolean, changed: boolean, reset: () => void }) {
  return (
    <div className="mt-auto flex items-center justify-end gap-2 border-t border-white/[0.07] px-5 py-4 @min-[48rem]:px-7">
      {changed && <Button type="button" variant="ghost" className={cn(secondary, 'text-zinc-300')} onClick={reset} disabled={saving}>Reset</Button>}
      <Button type="submit" className={primary} disabled={saving || !changed}>
        {saving ? spinner : <Check />} {saving ? 'Saving…' : 'Save changes'}
      </Button>
    </div>
  )
}

interface ProfileData {
  id: string
  email: string
  fullName: string
  avatarUrl: string
  defaultSessionDuration: number
  practiceReminders: boolean
  dailyReminderTime: string
}

export function SettingsClient({ initialProfile }: { initialProfile: ProfileData }) {
  const [activeTab, setActiveTab] = useState<SettingsSection>('account')

  // Chat ID state
  const [chatId, setChatId] = useState<string | null>(null)
  const [isCopied, setIsCopied] = useState(false)

  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    async function loadChatId() {
      try {
        const uid = await ensureFirebaseAuth(initialProfile.id, initialProfile.email)
        const id = await ensureUserChatId(uid)
        if (active) setChatId(id)
      } catch {
        if (active) setChatId('')
      }
    }
    void loadChatId()
    return () => { active = false }
  }, [initialProfile.id, initialProfile.email, attempt])

  const handleCopyChatId = async () => {
    if (!chatId) return
    try {
      await navigator.clipboard.writeText(chatId)
      setIsCopied(true)
      setTimeout(() => setIsCopied(false), 2000)
    } catch {
      showError('Couldn’t copy Chat ID', 'Check clipboard permissions in your browser.')
    }
  }

  // Account state
  const [fullName, setFullName] = useState(initialProfile.fullName)
  const [avatarUrl, setAvatarUrl] = useState(initialProfile.avatarUrl)
  const [isSavingAccount, setIsSavingAccount] = useState(false)

  // Password change dialog state
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false)
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [isChangingPassword, setIsChangingPassword] = useState(false)

  // Practice preferences state
  const [sessionDuration, setSessionDuration] = useState(initialProfile.defaultSessionDuration.toString())
  const [practiceReminders, setPracticeReminders] = useState(initialProfile.practiceReminders)
  const [dailyReminderTime, setDailyReminderTime] = useState(initialProfile.dailyReminderTime)
  const [isSavingPreferences, setIsSavingPreferences] = useState(false)

  const [savingReminder, setSavingReminder] = useState(false)
  const [savedTime, setSavedTime] = useState(initialProfile.dailyReminderTime)

  // Export & Delete state
  const [isExporting, setIsExporting] = useState(false)
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false)
  const [deleteConfirmation, setDeleteConfirmation] = useState('')
  const [isDeletingAccount, setIsDeletingAccount] = useState(false)

  const { success, error: showError } = useToast()
  const router = useRouter()

  // Handle Account Save
  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsSavingAccount(true)
    try {
      await updateProfile({ fullName, avatarUrl })
      success('Profile updated', 'Your account details have been saved.')
    } catch (err) {
      showError("Couldn't save profile", err instanceof Error ? err.message : 'Please try again.')
    } finally {
      setIsSavingAccount(false)
    }
  }

  // Handle Password Change
  const handleChangePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (newPassword !== confirmPassword) {
      showError("Passwords don't match", "Please make sure both passwords match.")
      return
    }
    setIsChangingPassword(true)
    try {
      await changePassword(newPassword)
      success('Password changed', 'Your password has been updated securely.')
      closePassword()
    } catch (err) {
      showError("Password update failed", err instanceof Error ? err.message : 'Please try again.')
    } finally {
      setIsChangingPassword(false)
    }
  }

  // Handle Practice Preferences Save
  const handleSavePracticePreferences = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsSavingPreferences(true)
    try {
      await updatePreferences({
        defaultSessionDuration: Number(sessionDuration)
      })
      success('Preferences saved', 'Default practice settings updated.')
    } catch (err) {
      showError("Couldn't save preferences", err instanceof Error ? err.message : 'Please try again.')
    } finally {
      setIsSavingPreferences(false)
    }
  }

  // Handle Data Export
  const handleExportData = async () => {
    setIsExporting(true)
    try {
      const data = await exportUserData()
      const jsonString = `data:text/json;charset=utf-8,${encodeURIComponent(JSON.stringify(data, null, 2))}`
      const downloadAnchor = document.createElement('a')
      downloadAnchor.setAttribute('href', jsonString)
      downloadAnchor.setAttribute('download', `FocusFlow_Backup_${new Date().toISOString().split('T')[0]}.json`)
      document.body.appendChild(downloadAnchor)
      downloadAnchor.click()
      downloadAnchor.remove()
      success('Data exported', 'Your backup JSON file has been downloaded.')
    } catch (err) {
      showError("Export failed", err instanceof Error ? err.message : 'Please try again.')
    } finally {
      setIsExporting(false)
    }
  }

  // Handle Account Deletion
  const handleDeleteAccountSubmit = async () => {
    if (deleteConfirmation !== 'DELETE') {
      showError('Confirmation mismatch', 'Please type DELETE to confirm.')
      return
    }
    setIsDeletingAccount(true)
    try {
      await deleteAccountData()
      success('Account data deleted', 'Your account data has been removed.')
      router.push('/auth/signin')
    } catch (err) {
      showError("Deletion failed", err instanceof Error ? err.message : 'Please try again.')
      setIsDeletingAccount(false)
    }
  }

  const toggleReminders = async () => {
    const next = !practiceReminders
    setSavingReminder(true)
    setPracticeReminders(next)
    try {
      await updatePreferences({ practiceReminders: next })
      success('Reminder updated', next ? 'Practice reminders enabled.' : 'Practice reminders disabled.')
    } catch {
      setPracticeReminders(!next)
      showError('Couldn’t update reminders', 'Please try again.')
    } finally {
      setSavingReminder(false)
    }
  }

  const saveReminderTime = async () => {
    if (!dailyReminderTime) {
      setDailyReminderTime(savedTime)
      return
    }
    if (dailyReminderTime === savedTime) return
    try {
      await updatePreferences({ dailyReminderTime })
      setSavedTime(dailyReminderTime)
      success('Reminder time saved')
    } catch {
      setDailyReminderTime(savedTime)
      showError('Couldn’t save reminder time', 'Please try again.')
    }
  }

  const closePassword = () => {
    setIsPasswordModalOpen(false)
    setNewPassword('')
    setConfirmPassword('')
  }
  const closeDelete = () => {
    setIsDeleteModalOpen(false)
    setDeleteConfirmation('')
  }

  return (
    <div className="space-y-5 @min-[44rem]:space-y-7">
      <header>
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.04em] @min-[44rem]:text-[34px]">Settings</h1>
          <QuickAdd inline />
        </div>
        <p className="mt-1.5 text-sm leading-5 text-zinc-400">Manage your account and workspace preferences.</p>
      </header>
      <SettingsTabs active={activeTab} onSelect={setActiveTab} />

      <div key={activeTab} id={`panel-${activeTab}`} role="tabpanel" aria-labelledby={`settings-${activeTab}`}
        className="min-w-0 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1.5 motion-safe:duration-200">
        {activeTab === 'account' && (
          <div className="grid min-w-0 gap-5 @min-[40rem]:grid-cols-[minmax(16rem,1fr)_minmax(0,1.8fr)] @min-[55rem]:gap-6">
            <ProfileCard
              name={fullName}
              email={initialProfile.email}
              avatar={initialProfile.avatarUrl}
              chatId={chatId}
              copied={isCopied}
              onCopy={handleCopyChatId}
              onRetry={() => { setChatId(null); setAttempt(attempt + 1) }}
              onChangePassword={() => setIsPasswordModalOpen(true)}
            />
            <form onSubmit={handleSaveAccount} className={cn(panel, 'flex flex-col')}>
              <div className={cn(inset, 'space-y-6')}>
                <Heading icon={UserRound} title="Profile details" description="Choose the name and photo people see in FocusFlow." />
                <div className="space-y-2">
                  <Label htmlFor="fullName">Display name</Label>
                  <Input id="fullName" autoComplete="name" value={fullName} required pattern=".*\S.*"
                    onChange={event => setFullName(event.target.value)} placeholder="Your name" className={field} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="email">Email address</Label>
                  <div className="relative">
                    <Mail aria-hidden className="absolute top-3.5 left-3.5 size-4 text-zinc-500" />
                    <Input id="email" value={initialProfile.email} readOnly aria-describedby="email-info"
                      className={cn(field, 'truncate px-10 text-zinc-400')} />
                    <LockKeyhole aria-hidden className="absolute top-3.5 right-3.5 size-4 text-zinc-500" />
                  </div>
                  <p id="email-info" className="text-xs text-zinc-400">Your sign-in provider manages this address.</p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="avatarUrl">Avatar URL <span className="text-xs font-normal text-zinc-400">Optional</span></Label>
                  <div className="relative">
                    <Link2 aria-hidden className="absolute top-3.5 left-3.5 size-4 text-zinc-500" />
                    <Input id="avatarUrl" value={avatarUrl} onChange={event => setAvatarUrl(event.target.value)}
                      inputMode="url" placeholder="https://example.com/photo.jpg" className={cn(field, 'pl-10')} />
                  </div>
                </div>
              </div>
              <SaveBar saving={isSavingAccount} changed={fullName !== initialProfile.fullName || avatarUrl !== initialProfile.avatarUrl}
                reset={() => { setFullName(initialProfile.fullName); setAvatarUrl(initialProfile.avatarUrl) }} />
            </form>
          </div>
        )}

        {activeTab === 'practice' && (
          <div className="space-y-5">
            <form onSubmit={handleSavePracticePreferences} className={panel}>
              <div className={cn(inset, 'space-y-7')}>
                <Heading icon={Clock3} title="Practice sessions" description="Set the default length for new learning sessions." />
                <fieldset>
                  <legend className="mb-3 text-sm font-medium">Session duration</legend>
                  <div className="grid grid-cols-5 gap-1.5 @min-[36rem]:gap-3">
                    {[30, 45, 60, 90, 120].map(minutes => (
                      <label key={minutes} className="cursor-pointer">
                        <input type="radio" className="peer sr-only" name="duration" checked={sessionDuration === String(minutes)}
                          onChange={() => setSessionDuration(String(minutes))} value={minutes} />
                        <span className="flex flex-col items-center gap-0.5 rounded-xl border border-white/10 bg-white/[0.02] py-4 text-zinc-400 transition-colors hover:border-white/25 peer-checked:border-blue-400/60 peer-checked:bg-blue-500/10 peer-checked:text-blue-300 peer-focus-visible:ring-2 peer-focus-visible:ring-blue-300">
                          <svg aria-hidden viewBox="0 0 36 36" className="mb-2 size-7 -rotate-90 fill-none stroke-current @min-[36rem]:size-9" strokeWidth="3">
                            <circle cx="18" cy="18" r="15" opacity=".15" />
                            <circle cx="18" cy="18" r="15" pathLength="120" strokeDasharray={`${minutes} 120`} strokeLinecap="round" />
                          </svg>
                          <strong className="text-base font-semibold text-white @min-[36rem]:text-xl">{minutes}</strong>
                          <span className="text-xs">min</span>
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              </div>
              <SaveBar saving={isSavingPreferences} changed={sessionDuration !== String(initialProfile.defaultSessionDuration)}
                reset={() => setSessionDuration(String(initialProfile.defaultSessionDuration))} />
            </form>
            <section className={cn(panel, inset, row)}>
              <Heading icon={CalendarDays} title="Weekly planning" description="Your weekly plan follows the practice days you choose for each skill." />
              <Link href="/skills" className="inline-flex shrink-0 items-center gap-1.5 text-sm font-medium text-blue-300 hover:text-blue-200">
                My skills <ArrowUpRight aria-hidden className="size-4" />
              </Link>
            </section>
          </div>
        )}

        {activeTab === 'notifications' && (
          <section className={cn(panel, inset, 'space-y-6')}>
            <Heading icon={Bell} title="Notifications" description="Choose when FocusFlow reminds you to practice." />
            <div className="flex items-center justify-between gap-4 border-t border-white/10 pt-6">
              <div>
                <h3 id="reminders" className="text-sm font-medium">Daily practice reminders</h3>
                <p className="mt-1 text-[13px] text-zinc-400">Get a reminder for scheduled learning sessions.</p>
              </div>
              <button type="button" role="switch" aria-checked={practiceReminders} aria-labelledby="reminders"
                onClick={toggleReminders} disabled={savingReminder}
                className="flex h-6 w-11 shrink-0 cursor-pointer rounded-full bg-zinc-700 p-0.5 transition-colors focus-visible:outline-blue-300 disabled:opacity-60 aria-checked:bg-blue-500">
                <span className={cn('size-5 rounded-full bg-white shadow motion-safe:transition-transform', practiceReminders && 'translate-x-5')} />
              </button>
            </div>
            {practiceReminders && (
              <div className={cn(row, 'border-t border-white/10 pt-6 motion-safe:animate-in motion-safe:fade-in')}>
                <Label htmlFor="reminderTime">Daily reminder time</Label>
                <Input type="time" id="reminderTime" value={dailyReminderTime} onChange={event => setDailyReminderTime(event.target.value)}
                  onBlur={saveReminderTime} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }}
                  className={cn(field, 'min-w-0 [color-scheme:dark] @min-[36rem]:w-40')} />
              </div>
            )}
          </section>
        )}

        {activeTab === 'data' && (
          <section className={cn(panel, inset, 'space-y-6')}>
            <Heading icon={ShieldCheck} title="Data & privacy" description="Download a personal copy of your FocusFlow records." />
            <div className={cn(row, 'border-y border-white/10 py-5')}>
              <h3 className="shrink-0 text-sm font-medium">Account owner</h3>
              <span className="text-sm text-zinc-300 [overflow-wrap:anywhere]">{initialProfile.email}</span>
            </div>
            <div className={row}>
              <div>
                <h3 className="flex items-center gap-2 text-sm font-medium"><FileJson aria-hidden className="size-4 text-blue-300" /> JSON backup</h3>
                <p className="mt-2 max-w-lg text-[13px] leading-5 text-zinc-400">Includes skills, learning sessions, notes, expenses, goals and budgets. Store the file somewhere private.</p>
              </div>
              <Button className={primary} onClick={handleExportData} disabled={isExporting}>
                {isExporting ? spinner : <Download />} {isExporting ? 'Exporting…' : 'Export my data'}
              </Button>
            </div>
          </section>
        )}

        {activeTab === 'danger' && (
          <div className="space-y-5">
            <section className={cn(panel, inset, row)}>
              <Heading icon={LogOut} title="Sign out" description="End your session on this device." />
              <form action={signout}>
                <Button type="submit" variant="outline" className={cn(secondary, 'w-full')}>Sign out</Button>
              </form>
            </section>
            <section className={cn(panel, inset, row, 'border-rose-400/20 bg-rose-400/[0.04]')}>
              <Heading danger icon={AlertTriangle} title="Delete account data" description="Permanently remove your profile, skills, sessions, weekly plans, notes, expenses, budgets and goals. This can’t be undone." />
              <Button variant="destructive" className={cn(secondary, 'text-rose-300')} onClick={() => setIsDeleteModalOpen(true)}>
                <Trash2 /> Delete account data
              </Button>
            </section>
          </div>
        )}
      </div>

      <Dialog open={isPasswordModalOpen} onOpenChange={open => { if (!open && !isChangingPassword) closePassword() }}>
        <DialogContent className={dialog} overlayClassName="bg-black/60" showCloseButton={!isChangingPassword}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg font-semibold"><KeyRound aria-hidden className="size-5 text-blue-300" /> Change password</DialogTitle>
            <DialogDescription>Use at least 6 characters.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleChangePasswordSubmit} className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="newPassword">New password</Label>
              <Input id="newPassword" type="password" autoComplete="new-password" value={newPassword} minLength={6} required
                onChange={event => setNewPassword(event.target.value)} className={field} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirmPassword">Confirm new password</Label>
              <Input id="confirmPassword" type="password" autoComplete="new-password" value={confirmPassword} minLength={6} required
                onChange={event => setConfirmPassword(event.target.value)} className={field} />
              {confirmPassword && newPassword !== confirmPassword && <p className="text-xs text-rose-300">Passwords don’t match.</p>}
            </div>
            <div className="flex flex-wrap-reverse justify-end gap-2">
              <Button type="button" variant="ghost" className={secondary} onClick={closePassword} disabled={isChangingPassword}>Cancel</Button>
              <Button type="submit" className={primary} disabled={isChangingPassword || newPassword.length < 6 || newPassword !== confirmPassword}>
                {isChangingPassword && spinner} Update password
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog open={isDeleteModalOpen} onOpenChange={open => { if (!open && !isDeletingAccount) closeDelete() }}>
        <DialogContent className={dialog} overlayClassName="bg-black/60" showCloseButton={!isDeletingAccount}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg font-semibold text-rose-300">
              <AlertTriangle aria-hidden className="size-5" /> Delete account data?
            </DialogTitle>
            <DialogDescription className="leading-6">
              This permanently removes your profile, skills, sessions, plans, notes, expenses, budgets and goals and signs you out. You can’t undo this action.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="confirmDelete">Type <strong className="font-mono text-rose-300">DELETE</strong> to confirm</Label>
            <Input id="confirmDelete" autoComplete="off" value={deleteConfirmation} className={field} onChange={event => setDeleteConfirmation(event.target.value)} />
          </div>
          <div className="flex flex-wrap-reverse justify-end gap-2">
            <Button variant="ghost" className={secondary} onClick={closeDelete} disabled={isDeletingAccount}>Cancel</Button>
            <Button variant="destructive" className={cn(secondary, 'text-rose-300')} onClick={handleDeleteAccountSubmit}
              disabled={isDeletingAccount || deleteConfirmation !== 'DELETE'}>
              {isDeletingAccount && spinner} Delete permanently
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
