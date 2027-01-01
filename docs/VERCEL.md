# Hosting on Vercel

WePosted runs on Vercel's free plan. Nothing stays running between requests there, so WePosted works a little differently:

| | On your own server | On Vercel |
|---|---|---|
| Database | Built in, or Postgres | Postgres, for example Supabase |
| Files | On disk | A private Vercel Blob store. Files over 4 MB go straight to it |
| Publishing | A worker that is always running | Vercel Queues wakes WePosted when the next post is due. A schedule also checks every 15 minutes, in case a message is lost |

Queues and Schedules are in beta. On the free plan the 15-minute check can start up to 15 minutes late, but it's only the backup.

## Set up the app

1. Create a Vercel project from the repository root. `vercel.json` sets up the queue and the schedule.
2. **Storage → Supabase:** create a database in the region your functions run in (Washington, D.C. unless you changed it) and connect it to Production. It sets `POSTGRES_URL`, which WePosted reads. Any other Postgres works too: set `DATABASE_URL`. Tables are created on the first request, and locked so that Supabase's own web API can't read them.
3. **Storage → Blob:** create a store with **Private** access and connect it.
4. Add these to **Production** under **Environment Variables**:

| Name | Value |
|---|---|
| `AUTH_SECRET` | 32 or more random characters: `npx auth secret` |
| `WEPOSTED_ENCRYPTION_KEY` | Another 32 or more. If it changes, every social account must be reconnected |
| `WEPOSTED_URL` | The address people open, without a slash at the end |
| `WEPOSTED_OWNER_EMAIL`, `WEPOSTED_OWNER_PASSWORD` | Your email and a password of 12 or more characters, if only you sign in |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | For more people: a Google OAuth client with the redirect address `{WEPOSTED_URL}/api/auth/callback/google` |
| `WEPOSTED_ALLOWED_EMAILS` | Who may sign in: emails or whole domains (`@example.com`), separated by commas |
| `ANTHROPIC_API_KEY` or `OPENAI_API_KEY` | Optional. Without either, AI writing uses simple templates |
| `WEPOSTED_AI` | Only with both keys: `claude` or `openai` |

5. Deploy.

With Google sign-in and no `WEPOSTED_ALLOWED_EMAILS`, anyone with a Google account can create a workspace and use your AI key and storage. Google's **Testing** mode doesn't prevent this, because WePosted only asks for a name and email.

Test accounts and the dev login are always off in production.

Point an uptime check at `/api/health`. It answers 503 when the database is down, an approved post is more than 30 minutes late, or the hourly work hasn't run for 3 hours.

Errors are kept for 30 days, without anyone's texts, addresses or keys. With `WEPOSTED_OWNER_EMAIL` set, that person gets a notification when something new breaks and finds the list under their name, in **Server status**.

## Before customers pay you

- **Vercel Pro.** Vercel's free plan isn't for commercial use, and it keeps logs for an hour.
- **A database plan with backups.** Supabase's free plan has none and pauses a project after a quiet week. Try restoring a backup once before you need it.
- **Spending limits** at your AI provider, and in Vercel under **Billing**, with an alert below each limit.
- **Payments**, as [Billing](BILLING.md) explains, with one real payment and refund of your own.
- **`WEPOSTED_SUPPORT_EMAIL`**, so people can reach you, and `WEPOSTED_UNLIMITED_EMAILS` with your own address.
- Then empty `WEPOSTED_ALLOWED_EMAILS`, which opens sign-in to everyone.

On a server that charges, up to 50 new people a day can draft a strategy before they choose a plan. `WEPOSTED_FREE_A_DAY` changes that.

The same project serves the public front page: `/` is `public/landing.html` for everyone, and the app starts at `/home`.
