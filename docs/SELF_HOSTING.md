# Running WePosted on your own server

You need a computer or server with [Docker](https://docs.docker.com/get-started/get-docker/) and about 4 GB of memory for the first build. Every feature is included, with no limits and nothing to pay us. You pay for your own server, your AI key and whatever a network charges.

To try it on your own computer without Docker, the [quick start](../README.md#quick-start) is shorter.

## 1. Get it

```bash
git clone https://github.com/Naman-alt-creator/weposted.git
cd weposted
cp .env.example .env
```

## 2. Fill in three things in `.env`

| Setting | Value |
|---|---|
| `AUTH_SECRET` | 32 or more random characters, for example from `openssl rand -hex 32` |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | People sign in with Google. In [Google Cloud](https://console.cloud.google.com/auth/clients), create a client of the type Web application with the redirect address `http://localhost:3000/api/auth/callback/google` |
| `WEPOSTED_ALLOWED_EMAILS` | Your email address. If it's empty, anyone with a Google account who can reach your server can sign in |

## 3. Start it

```bash
docker compose up -d --build
```

The first time takes several minutes. Then open http://localhost:3000.

This starts three things: the app, the worker that publishes posts when they're due, and a Postgres database. The database can only be reached from the same computer. The tables are created by themselves.

## 4. Add an AI key

Put `OPENAI_API_KEY` or `ANTHROPIC_API_KEY` in `.env` and run `docker compose up -d` again. Until then, writing uses simple templates.

The GEO agent asks the same AI what your buyers would ask. Add `PERPLEXITY_API_KEY` and it asks Perplexity too, with a score for each. `WEPOSTED_GEO_ASK` names others, such as `openai, claude, perplexity`.

To see Search Console and Analytics numbers in the app, follow [Google Search Console and Google Analytics](GOOGLE.md). To let the Coding agent connect to GitHub with one button, follow [The Coding agent](CODING_AGENT.md).

## 5. Connect your channels

Reddit works straight away, and so do the blogs articles can go to: WordPress, Webflow, Wix, HubSpot, Ghost, Dev.to and Hashnode. LinkedIn, X, Instagram and the others need an app of your own with that network. [Channels](CHANNELS.md) lists what each one asks for.

## Put it on the internet

Instagram and Threads fetch your pictures from your server, and most networks want an https address, so you'll need a domain.

1. Point the domain at your server.
2. Put something in front that adds https. [Caddy](https://caddyserver.com/docs/quick-starts/reverse-proxy) does it in one line: `caddy reverse-proxy --from posts.example.com --to localhost:3000`
3. In `.env`, set `WEPOSTED_URL=https://posts.example.com`, without a slash at the end.
4. In your Google client, add `https://posts.example.com/api/auth/callback/google`.
5. Run `docker compose up -d`.

Before you do this, set `POSTGRES_PASSWORD` in `.env` to a password of your own, using only letters and numbers. Postgres takes it when it first starts. To change it later, change it in the database too.

## Update

```bash
git pull
docker compose up -d --build
```

New tables and columns are added when the app starts. Make a backup first.

## Back up

Your posts are in the database and your pictures are in a volume. Copy both, and keep your `.env`: without its secrets, every social account has to be connected again.

```bash
docker compose exec -T db pg_dump -U weposted weposted > weposted.sql
docker compose cp app:/data ./weposted-files
```

## If something doesn't work

| What you see | What to check |
|---|---|
| The page doesn't open | `docker compose ps` shows what's running, and `docker compose logs app` says why it stopped |
| Google says the redirect address doesn't match | It has to be exactly `{WEPOSTED_URL}/api/auth/callback/google` |
| You can't sign in | Your email has to be in `WEPOSTED_ALLOWED_EMAILS` |
| Approved posts don't go out | `docker compose logs worker` |
| Port 3000 is taken | Set `WEPOSTED_PORT=8080` and `WEPOSTED_URL=http://localhost:8080`, and change the address in your Google client |

Still stuck? [Open an issue](https://github.com/Naman-alt-creator/weposted/issues) with the last lines of the logs. Take out any keys and email addresses first.

## Without the database container

The image also runs by itself, with the small built-in database. That's enough for one person, and the app publishes the posts itself.

```bash
docker build -t weposted .
docker run -d --name weposted -p 3000:3000 --env-file .env -v weposted:/data weposted
```

Prefer not to run a server? [Vercel](VERCEL.md) works too, or use the one we host at [weposted.app](https://weposted.app).
