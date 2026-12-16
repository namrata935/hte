import {
  Ban,
  Car,
  CheckCircle2,
  ClipboardCheck,
  DoorOpen,
  FileSignature,
  FlaskConical,
  GraduationCap,
  HeartPulse,
  Pill,
  Sparkles,
  SprayCan,
  Truck,
  User,
  UserPlus,
  Building2,
  type LucideIcon,
} from 'lucide-react'
import type { BarrierId, BedState } from '@/sim'

export const STATE_ICON: Record<BedState, LucideIcon> = {
  occupied: User,
  discharge_ordered: ClipboardCheck,
  awaiting_pickup: Car,
  patient_left: DoorOpen,
  needs_cleaning: SprayCan,
  cleaning: Sparkles,
  ready: CheckCircle2,
  assigned: UserPlus,
  blocked: Ban,
}

export const BARRIER_ICON: Record<BarrierId, LucideIcon> = {
  pharmacy: Pill,
  physician: HeartPulse,
  transport: Truck,
  snf: Building2,
  labs: FlaskConical,
  education: GraduationCap,
  paperwork: FileSignature,
}

export const BARRIER_COLOR: Record<BarrierId, string> = {
  pharmacy: '#14B8A6',
  physician: '#3B82F6',
  transport: '#6366F1',
  snf: '#8B5CF6',
  labs: '#0EA5E9',
  education: '#F59E0B',
  paperwork: '#EC4899',
}

export const PHASE_COLORS = {
  waitClean: '#F59E0B',
  clean: '#14B8A6',
  waitAssign: '#3B82F6',
  transit: '#94A3B8',
}
export const PHASE_LABELS = {
  waitClean: 'Waiting for cleaning',
  clean: 'Cleaning',
  waitAssign: 'Waiting for assignment',
  transit: 'Incoming transit',
}
