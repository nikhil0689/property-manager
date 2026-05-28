import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { OnboardingWizard } from './onboarding-wizard'

export default async function OnboardingPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: properties } = await supabase
    .from('properties')
    .select('id')
    .eq('owner_uid', user.id)
    .limit(1)

  if ((properties?.length ?? 0) > 0) redirect('/dashboard')

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <OnboardingWizard userId={user.id} />
    </div>
  )
}
