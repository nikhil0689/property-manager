import { buildDemoPortfolio } from './demo-data'

// Writes the demo portfolio (lib/demo-data.ts) for the shared demo owner.
// Run by scripts/load-demo.ts with the project's secret key, since nobody can
// sign in as the demo owner. Visitors only ever read these rows.

interface DBClient {
  from(table: string): any // eslint-disable-line @typescript-eslint/no-explicit-any
}

const BATCH = 500

export async function seedDemoPortfolio(supabase: DBClient, ownerUid: string, now: Date = new Date()): Promise<void> {
  const portfolio = buildDemoPortfolio(now)

  // Insert one at a time so the properties keep their order (created_at) in the picker.
  const propertyIds: string[] = []
  try {
    for (const seed of portfolio) {
      const { data, error } = await supabase
        .from('properties')
        .insert({ ...seed.property, owner_uid: ownerUid })
        .select('id')
        .single()
      if (error || !data) throw error ?? new Error('Could not create a demo property.')
      const propertyId = data.id as string
      propertyIds.push(propertyId)

      const withProperty = <T extends object>(rows: T[]) => rows.map((r) => ({ ...r, property_id: propertyId }))

      const writes: PromiseLike<{ error: unknown }>[] = []
      if (seed.mortgage) writes.push(supabase.from('mortgages').insert({ ...seed.mortgage, property_id: propertyId }))
      if (seed.summaries.length) {
        writes.push(supabase.from('yearly_mortgage_summaries').insert(withProperty(seed.summaries)))
      }
      if (seed.scenarios.length) writes.push(supabase.from('sale_scenarios').insert(withProperty(seed.scenarios)))
      const rows = withProperty(seed.transactions)
      for (let i = 0; i < rows.length; i += BATCH) {
        writes.push(supabase.from('transactions').insert(rows.slice(i, i + BATCH)))
      }
      for (const { error: err } of await Promise.all(writes)) {
        if (err) throw err
      }
    }
  } catch (err) {
    // Leave no half-built portfolio behind. Deleting a property removes its rows too.
    if (propertyIds.length) await supabase.from('properties').delete().in('id', propertyIds)
    throw err
  }
}

