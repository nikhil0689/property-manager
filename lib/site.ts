// Details shown on the privacy policy and terms.

export const LEGAL_UPDATED = 'December 13, 2026'

/**
 * Where people can write about their data or these terms. Set
 * NEXT_PUBLIC_CONTACT_EMAIL in Vercel; until then the pages point people to
 * Settings, where they can download or delete their data themselves.
 */
export const CONTACT_EMAIL = process.env.NEXT_PUBLIC_CONTACT_EMAIL?.trim() || null
