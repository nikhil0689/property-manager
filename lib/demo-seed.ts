import { buildDemoPortfolio } from './demo-data'

// Writes a fresh copy of the demo portfolio for one signed-in user, with that
// user's own session, so the normal row-level security rules apply: the rows
// belong to this visitor only, and nobody else can see or change them.

interface DBClient {
  from(table: string): any // eslint-disable-line @typescript-eslint/no-explicit-any
}

const BATCH = 500

export async function seedDemoAccount(supabase: DBClient, ownerUid: string, now: Date = new Date()): Promise<void> {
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
