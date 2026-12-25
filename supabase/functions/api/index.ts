// The TwoTickets API as one Supabase Edge Function. It is named "api", so a request to
// https://<project>.supabase.co/functions/v1/api/v1/... reaches the server's /api/v1/... routes unchanged.
//
// The server itself is server/, which Render runs too. `npm run build:function` bundles it, with the package
// versions in package-lock.json, into ./server.js (not committed); then deploy. See docs/supabase-function.md.
import './server.js'
