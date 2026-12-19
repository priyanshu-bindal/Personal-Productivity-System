import { Suspense } from "react"
import { redirect } from "next/navigation"
import { getNotes, getSimpleSkills } from "@/lib/actions"
import { getCurrentUser } from "@/lib/auth"
import { NotesWorkspace } from "@/components/notes/NotesWorkspace"
import { TrafficLoader } from "@/components/ui/traffic-loader"
import type { NoteSkillSummary } from "@/lib/notes-types"

async function NotesContent() {
  const user = await getCurrentUser()
  if (!user) {
    redirect("/auth/signin")
  }

  const [notes, rawSkills] = await Promise.all([
    getNotes(),
    getSimpleSkills(),
  ])

  const skills: NoteSkillSummary[] = (rawSkills || []).map((s: Record<string, unknown>) => ({
    id: String(s.id),
    name: String(s.name ?? ""),
    category: typeof s.category === "string" ? s.category : null,
  }))

  return (
    <div className="min-w-0 w-full max-w-6xl mx-auto p-4 sm:p-6 md:p-10 pb-24 md:pb-12 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <NotesWorkspace initialNotes={notes} skills={skills} userId={user.id} />
    </div>
  )
}

export default function NotesPage() {
  return (
    <Suspense
      fallback={
        <div className="p-10 flex justify-center items-center min-h-[40vh]">
          <TrafficLoader size="md" />
        </div>
      }
    >
      <NotesContent />
    </Suspense>
  )
}
