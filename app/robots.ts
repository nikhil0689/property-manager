import type { MetadataRoute } from 'next'

// Only the home page, privacy policy and terms are public; everything else
// needs an account.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', allow: ['/$', '/opengraph-image', '/privacy', '/terms'], disallow: '/' },
  }
}
