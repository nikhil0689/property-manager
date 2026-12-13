// The shared, view-only demo ("Try the demo" on the home page).
//
// One made-up owner holds the sample portfolio from lib/demo-data.ts. Visitors
// don't sign in: the demo cookie lets them open the app pages, and the
// database lets the signed-out (anon) role read this owner's rows and nothing
// else (migration 015). Nobody can sign in as this owner, and nothing a
// visitor does can change its data. Load it once with `npm run demo:load`.

export const DEMO_OWNER_ID = 'de300000-0000-4000-8000-000000000001'
export const DEMO_COOKIE = 'demo_view'
