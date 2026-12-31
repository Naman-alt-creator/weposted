# Changes

What's new for people who run WePosted, newest first. Back up before you update. New tables and columns are added when the app starts.

## 31 December 2026

**New**
- Give WePosted a website and watch it work: it writes your strategy, voice guide and competitor comparison, checks the site and starts the agents
- The Agents Feed on Home: every post, article, reply and fix in one place, to approve, edit or skip
- New drafts every day for the free days of the coming week. It stops while five posts wait for you
- Sign in with a password on your own server, without setting up Google: `WEPOSTED_OWNER_EMAIL` and `WEPOSTED_OWNER_PASSWORD`
- Download a copy of a brand, and delete your account, in Settings
- `/api/health` for an uptime check
- A limit of 120 API calls a minute for each person: `WEPOSTED_CALLS_PER_MINUTE`
- `WEPOSTED_DB_PORT`, for servers that already run Postgres

**Changed**
- Setup is three questions: your goals, what you want to post and your website
- A strategy made from your website is used at once. You can still change it, and approve your changes
- WePosted now keeps to one brand for each person and one account on each channel. Brands and accounts you already have keep working, but you can't add more
- Teammates are gone, and old invite links stop working. Approval links stay

**Better**
- Reads websites that are built by JavaScript
- Safety headers on every page

## 30 December 2026

- SEO, AEO, GEO, Writer and Coding agents
- AI pictures, and a site audit in Analytics
- Google Search Console and Google Analytics, connected separately
- Browser sign-in for AI agents over MCP
- The app offers 6 channels. Accounts on other channels keep working

## 26 December 2026

- A big post window with a preview that looks like the channel's own
- Context files you can read in the app

## 25 December 2026

- Content strategy from your website, a planned week, and learning from your edits and results
- An agent for each channel, with a chat
- Several brands, teammates and approval links for clients

## 24 December 2026

- First public version: posts for each platform, queue, calendar, analytics, REST API, MCP server and command line
