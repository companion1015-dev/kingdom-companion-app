# Kingdom Companion: Live Prayer Room (Phase 1)

Video + audio + chat prayer rooms with host controls, built on LiveKit.

## Setup (about 20 minutes)
1. Create a free LiveKit Cloud project at cloud.livekit.io. Copy the URL, API key and secret.
2. Copy these folders into your Next.js project, keeping the same paths: `lib/`, `app/api/prayer/`, `app/prayer/`.
3. Install: `npm i @supabase/supabase-js livekit-client livekit-server-sdk @livekit/components-react @livekit/components-styles`
4. Add the variables from `.env.example` in Vercel > Settings > Environment Variables, then redeploy.
5. Open `lib/prayer-client.ts` and fix the first import so it points to your Supabase browser client. Login is already handled: the server checks the Supabase token (needs your existing `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` in Vercel).
6. Add a "Live Prayer" button in your app that links to `/prayer`.

## Notes
- No database needed: the host is identified by the user ID in the room link.
- Not included yet: waiting room, recording, YouTube/Facebook broadcast (Phase 2/3).
- If your project doesn't use the `@/` import alias, change `@/lib/prayer` to a relative path.
- Untested: this code has not been run against a live LiveKit project yet.
