// Loads the shared demo owner and its sample portfolio, once.
//
//   SUPABASE_SECRET_KEY=... npm run demo:load
//
// Uses NEXT_PUBLIC_SUPABASE_URL from .env.local (or the environment) and the
// project's secret key (Supabase → Project Settings → API Keys → Secret keys,
// or the older service_role key). Keep that key out of .env files you commit
// and out of Vercel: only this script needs it.
//
// Running it again changes nothing once the demo is loaded.

import { createClient } from '@supabase/supabase-js'
import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { DEMO_OWNER_ID } from '../lib/demo'
import { seedDemoPortfolio } from '../lib/demo-seed'

async function main() {
  if (existsSync('.env.local')) process.loadEnvFile('.env.local')

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) {
    console.error('Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY first (see the top of scripts/load-demo.ts).')
    process.exit(1)
  }

  const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })

  // The demo owner is a real auth user only because properties.owner_uid must
  // point at one. It gets a random password nobody keeps and is banned, so no
  // one can ever sign in as it.
  const { data: found } = await supabase.auth.admin.getUserById(DEMO_OWNER_ID)
  if (!found?.user) {
    const { error } = await supabase.auth.admin.createUser({
      id: DEMO_OWNER_ID,
      email: 'demo-owner@example.com',
      password: randomBytes(32).toString('base64url'),
      email_confirm: true,
      ban_duration: '876000h',
      user_metadata: { demo: true },
    })
    if (error) throw error
    console.log('Created the demo owner.')
  }

  const { count, error } = await supabase
    .from('properties')
    .select('id', { count: 'exact', head: true })
    .eq('owner_uid', DEMO_OWNER_ID)
  if (error) throw error
  if (count) {
    console.log(`The demo is already loaded (${count} properties). Nothing changed.`)
    return
  }

  await seedDemoPortfolio(supabase, DEMO_OWNER_ID)
  console.log('Demo loaded: 3 properties.')
}

main().catch((err) => {
  console.error('Loading the demo failed:', err)
  process.exit(1)
})
