'use client'

import { useState, useEffect } from 'react'
import { usePathname } from 'next/navigation'
import { Plus, CheckSquare, BookOpen, StickyNote, IndianRupee } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { motion } from 'framer-motion'
import { CreateTaskModal } from './tasks/TaskModals'
import { CreateNoteModal } from './notes/NoteModals'
import { SkillModal } from './skills/SkillModal'
import { AddExpenseModal } from './money/AddExpenseModal'
import { getSkills } from '@/lib/actions'

export function QuickAdd({ inline = false }: { inline?: boolean }) {
  const pathname = usePathname()
  const [isOpen, setIsOpen] = useState(false)
  const [activeModal, setActiveModal] = useState<'task' | 'expense' | 'skill' | 'note' | null>(null)
  const [skills, setSkills] = useState<Awaited<ReturnType<typeof getSkills>>>([])

  // Fetch skills for modals that need them
  useEffect(() => {
    if (activeModal === 'task' || activeModal === 'note') {
      getSkills().then(setSkills).catch(console.error)
    }
  }, [activeModal])

  if (pathname?.startsWith('/messages') || pathname?.startsWith('/money')) {
    return null
  }

  return (
    <>
      <div className={inline ? 'shrink-0' : 'fixed bottom-[calc(4rem+1rem+env(safe-area-inset-bottom,0px))] right-4 md:bottom-10 md:right-10 z-50'}>
        <DropdownMenu onOpenChange={setIsOpen}>
          <DropdownMenuTrigger aria-label="Quick add" className="focus-visible:outline-2 focus-visible:outline-blue-400 rounded-full">
            <motion.div
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              className={inline
                ? 'flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/10'
                : 'h-12 w-12 sm:h-14 sm:w-14 rounded-full bg-primary text-primary-foreground shadow-lg flex items-center justify-center hover:bg-primary/90'}
            >
              <motion.div
                animate={{ rotate: isOpen ? 45 : 0 }}
                transition={{ type: "spring", stiffness: 260, damping: 20 }}
              >
                <Plus className={inline ? 'size-4' : 'h-5 w-5 sm:h-6 sm:w-6'} />
              </motion.div>
              {inline && 'Quick add'}
            </motion.div>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" sideOffset={12} className="w-52 sm:w-56 p-2 rounded-xl shadow-xl">
            <DropdownMenuItem 
              className="py-2.5 px-3.5 sm:py-3 sm:px-4 cursor-pointer gap-3 rounded-lg focus:bg-primary/10 text-xs sm:text-sm"
              onClick={() => setActiveModal('task')}
            >
              <CheckSquare className="h-4 w-4 text-primary" />
              <span className="font-medium">Add Task</span>
            </DropdownMenuItem>
            <DropdownMenuItem 
              className="py-2.5 px-3.5 sm:py-3 sm:px-4 cursor-pointer gap-3 rounded-lg focus:bg-primary/10 text-xs sm:text-sm"
              onClick={() => setActiveModal('expense')}
            >
              <IndianRupee className="h-4 w-4 text-emerald-500" />
              <span className="font-medium">Add Expense</span>
            </DropdownMenuItem>
            <DropdownMenuItem 
              className="py-2.5 px-3.5 sm:py-3 sm:px-4 cursor-pointer gap-3 rounded-lg focus:bg-primary/10 text-xs sm:text-sm"
              onClick={() => setActiveModal('skill')}
            >
              <BookOpen className="h-4 w-4 text-blue-500" />
              <span className="font-medium">Add Skill</span>
            </DropdownMenuItem>
            <DropdownMenuItem 
              className="py-2.5 px-3.5 sm:py-3 sm:px-4 cursor-pointer gap-3 rounded-lg focus:bg-primary/10 text-xs sm:text-sm"
              onClick={() => setActiveModal('note')}
            >
              <StickyNote className="h-4 w-4 text-purple-500" />
              <span className="font-medium">Add Note</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <CreateTaskModal 
        isOpen={activeModal === 'task'} 
        onClose={() => setActiveModal(null)} 
        skills={skills} 
      />
      <AddExpenseModal
        isOpen={activeModal === 'expense'}
        onClose={() => setActiveModal(null)}
      />
      <CreateNoteModal 
        isOpen={activeModal === 'note'} 
        onClose={() => setActiveModal(null)} 
        skills={skills} 
      />
      <SkillModal 
        isOpen={activeModal === 'skill'} 
        onClose={() => setActiveModal(null)} 
      />
    </>
  )
}
