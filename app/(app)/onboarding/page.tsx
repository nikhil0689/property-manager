import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getViewer } from '@/lib/viewer'
import { OnboardingWizard } from './onboarding-wizard'

export default async function OnboardingPage() {
  const supabase = await createClient()
  const viewer = await getViewer(supabase)
  if (!viewer) redirect('/login')
  // Demo visitors can't add properties. With no sample data loaded, the
  // other pages send them here, so explain on the home page instead.
  if (!viewer.userId) redirect('/?demo=unavailable')

  return (
    <div className="min-h-screen flex items-center justify-center bg-[var(--bg-base)] p-4">
      <OnboardingWizard userId={viewer.userId} />
    </div>
  )
}
