# Gas Tracker

Private single-user gas payment and meter tracker. React + Vite PWA, Supabase Auth/Postgres/Private Storage.

## Local development
1. `npm install`
2. Copy `.env.example` to `.env` and fill in the Supabase project URL and publishable key.
3. Create the first user in Supabase Dashboard → Authentication → Users.
4. `npm run dev`

## GitHub Pages
Add repository Actions secrets:
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`

Then enable Settings → Pages → Build and deployment → GitHub Actions. The workflow deploys on pushes to main.

The app shell is cacheable; authenticated Supabase data and private files are never cached by the service worker. Never put a service_role/secret key in frontend code.
