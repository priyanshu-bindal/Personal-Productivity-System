import { Coffee, Bus, ShoppingBag, GraduationCap, Gamepad2, Receipt, HeartPulse, Plane, User, Repeat, Users, HelpCircle } from 'lucide-react'

export const CategoryIcons: Record<string, typeof Coffee> = {
  'Food': Coffee,
  'Transport': Bus,
  'Shopping': ShoppingBag,
  'Education': GraduationCap,
  'Entertainment': Gamepad2,
  'Bills': Receipt,
  'Health': HeartPulse,
  'Travel': Plane,
  'Personal': User,
  'Subscriptions': Repeat,
  'Family': Users,
  'Other': HelpCircle
}
