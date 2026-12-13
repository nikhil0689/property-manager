'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Download, Trash2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { useViewOnly } from '@/components/view-only'

const CONFIRM_WORD = 'DELETE'

// "Your account" in Settings: download everything as one file, or delete the
// account and all its data (migration 016's delete_my_account()).
export function AccountCard({ email }: { email: string | null }) {
  const { blockIfDemo } = useViewOnly()
  const [open, setOpen] = useState(false)
  const [confirm, setConfirm] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function download() {
    if (blockIfDemo()) return
    window.location.href = '/account/export'
  }

  async function deleteAccount() {
    if (blockIfDemo() || confirm !== CONFIRM_WORD) return
    setDeleting(true)
    setError(null)
    const supabase = createClient()
    const { error } = await supabase.rpc('delete_my_account')
    if (error) {
      setDeleting(false)
      setError('Your account could not be deleted. Nothing was removed. Please try again.')
      return
    }
    await supabase.auth.signOut()
    window.location.href = '/'
  }

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="text-sm md:text-base text-[var(--text-primary)]">Your Account</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          {email && (
            <div>
              <p className="text-[11px] text-[var(--text-muted)] uppercase tracking-[0.06em]">Signed in as</p>
              <p className="text-sm font-medium mt-0.5 text-[var(--text-primary)] break-all">{email}</p>
            </div>
          )}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-medium text-[var(--text-primary)]">Download my data</p>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">Every property, loan, transaction and sale plan, as one JSON file.</p>
            </div>
            <Button variant="outline" size="sm" onClick={download} className="shrink-0">
              <Download className="h-3.5 w-3.5 mr-1" /> Download
            </Button>
          </div>
          <div className="flex flex-col gap-3 border-t border-[var(--border-subtle)] pt-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-medium text-[var(--text-primary)]">Delete account</p>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">Removes your account and every property in it. This can&rsquo;t be undone.</p>
            </div>
            <Button variant="destructive" size="sm" onClick={() => { if (!blockIfDemo()) setOpen(true) }} className="shrink-0">
              <Trash2 className="h-3.5 w-3.5 mr-1" /> Delete account
            </Button>
          </div>
          <p className="text-xs text-[var(--text-muted)]">
            See the <Link href="/privacy" className="underline underline-offset-2 hover:text-[var(--text-primary)]">privacy policy</Link> and{' '}
            <Link href="/terms" className="underline underline-offset-2 hover:text-[var(--text-primary)]">terms of use</Link>.
          </p>
        </CardContent>
      </Card>

      <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) { setConfirm(''); setError(null) } }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete your account?</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-sm text-[var(--text-secondary)]">
            <p>This permanently deletes your account and all your properties, loans, transactions and sale plans. It can&rsquo;t be undone.</p>
            <p>You may want to download your data first.</p>
            <div className="space-y-1.5">
              <Label htmlFor="confirm-delete" className="text-xs text-[var(--text-secondary)]">Type {CONFIRM_WORD} to confirm</Label>
              <Input id="confirm-delete" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" />
            </div>
            {error && <p className="text-[var(--negative)]">{error}</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button variant="destructive" onClick={deleteAccount} disabled={deleting || confirm !== CONFIRM_WORD}>
              {deleting ? 'Deleting…' : 'Delete account'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
