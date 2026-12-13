import type { MetadataRoute } from 'next'

// Only the home page is public; everything else needs an account.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', allow: ['/$', '/opengraph-image'], disallow: '/' },
  }
}
