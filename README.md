# Law Hub

A premium Akron Law command center for classes, assignments, readings, degree progress, GPA planning, organizations, service hours, events, and professional connections.

## Local Development

```bash
pnpm install
pnpm dev
```

Open `http://localhost:5173`.

## Production Accounts And Sync

Law Hub works in local demo mode without credentials. Local changes save immediately in the browser with `localStorage`, so work is not lost if the connection drops. To enable private accounts and cross-device sync:

1. Create a Supabase project.
2. Run `supabase/schema.sql` in the Supabase SQL editor.
3. Copy `.env.example` to `.env.local`.
4. Add:

```bash
VITE_SUPABASE_URL=your_supabase_project_url
VITE_SUPABASE_ANON_KEY=your_supabase_publishable_or_anon_key
```

The app stores each user's workspace in `public.law_hub_profiles.data` with Supabase row-level security.

Admin access control is managed in Supabase too. The schema creates:

- `law_hub_access_codes` for signup invite codes.
- admin-only policies for `sms579@uakron.edu`.
- access-code validation and redemption functions.
- `access_status` on user profiles so the admin can revoke or restore access.

When Supabase is configured and a user is signed in:

- Changes save locally first.
- Online changes sync to `law_hub_profiles`.
- Offline changes remain on the device and sync after the browser comes back online.
- Each user only has access to their own workspace row through row-level security.

## Offline App Shell

The production build registers `public/sw.js` as a service worker. After the first successful visit to the deployed app, the browser can reopen the Law Hub shell offline. Data edits still save locally while offline; cloud sync resumes when the browser is online again.

## AI Assistant

The browser never receives the OpenAI API key. AI mode runs through `api/assistant.js`, which is designed for Vercel serverless deployment.

For local demo parsing, leave:

```bash
VITE_LAW_HUB_AI_MODE=local
```

For deployed AI mode, set:

```bash
VITE_LAW_HUB_AI_MODE=api
OPENAI_API_KEY=your_openai_key
OPENAI_MODEL=gpt-5.5
```

The assistant returns staged actions such as:

- `create_event`
- `log_service_hours`
- `add_assignment`
- `add_reading`
- `add_contact`
- `answer_gpa`

The React app executes safe actions and keeps undo support for recent assistant changes.

## Deployment

Use Vercel for the first live version:

1. Import this repo into Vercel.
2. Add the environment variables above.
3. Set the build command to `pnpm build`.
4. Set the output directory to `dist`.
5. Deploy.

Vercel will serve the Vite app and the `/api/assistant` serverless function.
