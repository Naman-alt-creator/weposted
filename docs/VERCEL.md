# Hosting on Vercel

Cadence runs on Vercel's free plan. Nothing stays running between requests there, so Cadence works a little differently:

| | On your own server | On Vercel |
|---|---|---|
| Database | Built in, or Postgres | Postgres, for example Neon from Vercel's marketplace |
| Files | On disk | A private Vercel Blob store. Files over 4 MB go straight to it |
| Publishing | A worker that is always running | Vercel Queues wakes Cadence when the next post is due. A schedule also checks every 15 minutes, in case a message is lost |

Queues and Schedules are in beta. On the free plan the 15-minute check can start up to 15 minutes late, but it's only the backup.

## Set up the app

1. Create a Vercel project from the repository root. `vercel.json` sets up the queue and the schedule.
2. **Storage → Neon (Postgres):** create a database and connect it. It sets `DATABASE_URL`. Tables are created on the first request.
3. **Storage → Blob:** create a store with **Private** access and connect it.
4. Add these to **Production** under **Environment Variables**:

| Name | Value |
|---|---|
| `AUTH_SECRET` | 32 or more random characters: `npx auth secret` |
| `CADENCE_ENCRYPTION_KEY` | Another 32 or more. If it changes, every social account must be reconnected |
| `CADENCE_URL` | The address people open, without a slash at the end |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | A Google OAuth client with the redirect address `{CADENCE_URL}/api/auth/callback/google` |
| `CADENCE_ALLOWED_EMAILS` | Who may sign in: emails or whole domains (`@example.com`), separated by commas |
| `ANTHROPIC_API_KEY` | Optional. Without it, AI writing uses simple templates |

5. Deploy.

Without `CADENCE_ALLOWED_EMAILS`, anyone with a Google account can create a workspace and use your Anthropic key and storage. Google's **Testing** mode doesn't prevent this, because Cadence only asks for a name and email.

Test accounts and the dev login are always off in production.

## Set up the landing page

`landing/` is one static page. Create a second project with `landing` as its root directory, and replace the app address in `landing/index.html` with yours.
