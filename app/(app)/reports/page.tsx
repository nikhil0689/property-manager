import { redirect } from 'next/navigation'
import { currentYear } from '@/lib/format'

export default async function ReportsIndexPage() {
  redirect(`/reports/${currentYear()}`)
}
