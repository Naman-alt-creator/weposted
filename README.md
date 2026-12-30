# WePosted

**WePosted, that does social and organic marketing for you.**

Its agents write your posts and articles, and help people find your site in Google and AI answers. It's open source, and it does the work itself: deciding what to say and writing it.

![WePosted](public/share.png)

[Run it yourself](docs/SELF_HOSTING.md) · [Use the hosted version](https://weposted.app) · [What works](#what-works) · [Channels](docs/CHANNELS.md) · [Contribute](CONTRIBUTING.md)

Add your website and it drafts a strategy. Once you approve that, it plans your week: it picks the ideas and times and writes each post for every channel in your voice. It publishes what you approve. Nothing goes out without your approval, and the code is open source.

**Who it's for:** founders and small teams without a marketing team. SaaS founders, people building alone, small businesses, one- or two-person marketing teams, and agencies with several clients.

> **Status: early.** The app, API, command line and MCP server all work with test accounts. It focuses on 6 channels. Most have only been tested against pretend servers so far, and all but Reddit need your own developer app with that network.

## What works

| | |
|---|---|
| **Smart crossposting** | One original becomes a native version per platform, with its own format, length, hook and call to action. Numbers, links, mentions or claims that aren't in your original are flagged |
| **An agent per channel** | The LinkedIn agent, the X agent and so on. Each knows its platform's formats, limits and what the platform itself says about its feed, with a link to where it says so. It follows the rules you give it and writes every version for its channel |
| **Reddit agent** | Finds threads where you could help with web search, reads the community's rules, and drafts a reply that says who you are. You post it from your own account |
| **SEO agent** | Reads up to 50 pages of your website every day, puts the two most important fixes first with lines to paste, and writes titles and descriptions if you ask. Shows the pages up to three competitors add. [Connect Google Search Console and Analytics](docs/GOOGLE.md) to see your clicks, positions and visits |
| **AEO agent** | Checks whether your own pages answer up to 10 questions people ask. An answer counts only if its words are on the page, and it quotes them. Writes the missing ones from facts on your site, and says what only you can add |
| **GEO agent** | Asks an AI with live web search up to 25 questions your buyers might ask, every week, without saying who wants to know. Scores how often you are named, for each AI that has a key, and shows who was named instead, how it described you and which pages it read. Writes two changes a day for your pages, ready to paste. Makes an llms.txt. Checks which AI crawlers your robots.txt lets in |
| **Writer agent** | Writes articles for your site, each for one search, from your own pages and notes, with links to your other pages and a picture. When you ask, or by itself up to once a day. Claims that aren't on your pages are flagged. Updates old pages, rewrites one part, and publishes after you've read it: to WordPress, Webflow, Wix, HubSpot, Ghost, Dev.to or Hashnode, now or at a set time, or as a pull request on GitHub, and your channels' agents can write posts about it |
| **Coding agent** | Reads your website's code on GitHub, fixes up to five things the agents above found, and opens one pull request with a reason for every change. It never merges, and it leaves settings, secrets, workflows and tests alone. [How to set it up](docs/CODING_AGENT.md), or copy the same fixes for your own coding tool |
| **Chat** | Ask about your plan or results, or ask one agent for a post. It suggests drafts and rules. You decide which to keep, and nothing goes out from the chat |
| **AI writing** | Generate, rewrite, improve, shorten, expand, hooks, captions, hashtags, in your brand voice |
| **Ideas from your work** | Paste release notes, or link a changelog or public GitHub repository, and get up to 5 post ideas. Each shows the lines it came from; ideas whose lines aren't in the source are dropped |
| **Strategy from your website** | Takes the address of your own website, reads up to 5 of its public pages, and drafts who you're for, what to be known for, topics and post ideas. You change and approve it before it guides any writing |
| **A planned week** | Picks ideas from the approved strategy, writes each one for every connected channel and gives it a time from your queue. You read the week and approve it in one go. After that it writes the next week each Friday, until you switch it off or leave a week unapproved |
| **Learns from your edits** | Once you've changed and approved three posts, it looks for what your changes have in common and follows that from then on. A preference needs at least two edits behind it. You can reword or remove any of them |
| **Learns from results** | Compares each post with your own average on that channel. With enough measured posts it leans toward the topics and times that did better. Until then it says there isn't enough to go on |
| **Weekly summary** | On Monday: what went out, its numbers next to the week before, the post with the most engagement and what didn't go out. In the app, not by email |
| **Several brands** | Each has its own strategy, voice, channels, posts and teammates. Invite people with a link |
| **Client approval** | Send a client a link. They read each post as it will look, and approve it or ask for changes, without an account. If the text changes, the approval no longer counts |
| **Timing** | A set time, a weekly queue, or now. One calendar for everything |
| **Reliable publishing** | Interrupted posts continue where they stopped. If WePosted can't tell whether a post went out, it asks you instead of posting twice |
| **Analytics** | Views, likes, comments, shares, followers, platform comparison, top posts, and best times once you have at least 20 measured posts |
| **App** | What needs you today, a window for writing posts, calendar, queue, analytics and an agent for each channel, on desktop and mobile |
| **Access** | REST API, MCP server and CLI, all built from one list of operations |

| Channel | Publishing | Analytics |
|---|---|---|
| LinkedIn | Posts, images, video, document carousels | Needs a separate LinkedIn approval |
| X | Posts, threads, images, GIFs, video | Yes. X charges for posting and reading |
| Instagram, TikTok, Facebook Pages | Yes, once the network has approved your app. Tested only against pretend servers so far | Whatever the network shares |
| Reddit | WePosted writes it, you paste it | No |

Articles can go to WordPress, Webflow, Wix, HubSpot, Ghost, Dev.to, Hashnode or a GitHub repository. All the networks except Reddit need an app of your own with that network. [Channels](docs/CHANNELS.md) says what each one asks for and what it has been tried with.

## Quick start

Needs Node.js 20.9 or later.

```bash
npm install
cp .env.example .env     # set AUTH_SECRET, and WEPOSTED_SANDBOX=true to try publishing safely
npm run dev
```

Open http://localhost:3000 and choose **Log in**, then **Continue as dev user**. You don't need a database (one is built in) or an AI key (demo mode uses simple templates).

For real writing, add one key:

- **Claude:** `ANTHROPIC_API_KEY`. Writes with `claude-opus-5-6` and checks facts with `claude-haiku-5-5`. Opus 5.6 needs an Anthropic organization with 30-day data retention.
- **OpenAI:** `OPENAI_API_KEY`. Writes with `gpt-6.1-terra` and checks facts with `gpt-6-luna`.

With both keys, `WEPOSTED_AI=claude` or `WEPOSTED_AI=openai` picks one. The models and effort can be changed in `.env`.

Follow the short setup, add a test account and write your first post. Test accounts go through every step but publish nothing. API keys are under **Settings → Developer**.

## Command line

```bash
node cli/weposted.mjs login
node cli/weposted.mjs posts create --title "Shorter onboarding" --body-file post.md
node cli/weposted.mjs posts adapt <id> --platforms linkedin,x
node cli/weposted.mjs posts approve <id> --mode queue
node cli/weposted.mjs                   # every command
```

The CLI has no dependencies and reads its commands from the server, so new features appear without an update. See [API, CLI and MCP](docs/API.md).

## MCP

Give your AI agent the address `{WEPOSTED_URL}/api/mcp`. It opens WePosted in your browser, where you sign in, pick a brand and choose whether it may look, write or publish. There are [steps for 22 agents](https://weposted.app/mcp), such as ChatGPT, Claude and Codex.

Without a browser, send an API key as a Bearer token, or run it through the CLI:

```json
{ "mcpServers": { "weposted": { "command": "node", "args": ["/path/to/weposted/cli/weposted.mjs", "mcp"], "env": { "WEPOSTED_URL": "http://localhost:3000", "WEPOSTED_API_KEY": "wep_..." } } } }
```

Give an agent or a key the `publish` permission only if it may put posts live.

## Connecting real accounts

Create a developer app with each platform, add the redirect address `{WEPOSTED_URL}/api/connect/{platform}/callback`, and put its ID and secret in `.env`. Things to know first:

- **Instagram and Threads** need a professional Instagram account, a public https `WEPOSTED_URL` for media, and Meta's app review before other people can connect.
- **LinkedIn** apps need "Share on LinkedIn" and "Sign In with LinkedIn using OpenID Connect". Most apps get 60-day access without renewal, so people reconnect every two months.
- **X** charges per use. Check its current prices.

## Running it on your own server

```bash
cp .env.example .env     # set AUTH_SECRET and the Google sign-in
docker compose up -d --build
```

This starts the app, the worker that publishes and a Postgres database. [Running WePosted on your own server](docs/SELF_HOSTING.md) goes through it step by step, with https, updates and backups.

Without Docker: set `DATABASE_URL` and `WEPOSTED_INLINE_WORKER=false` in `.env`, run `npm run build && npm start`, and run `npm run worker` in a second terminal. You can run several workers. Uploaded files are stored on disk, so the web server and the workers must share `WEPOSTED_MEDIA_DIR`.

To host it on Vercel instead, see [Hosting on Vercel](docs/VERCEL.md). To charge people for it, see [Billing](docs/BILLING.md).

**Not built yet:** email notifications, file storage other than disk and Vercel Blob, and request rate limits.

## How it's built

```
src/
  platforms/   one adapter per platform, and the rules shared by all of them
  core/        accounts, publishing, jobs, media, analytics
  ai/          writing, adapting and fact checks
  ops/         every operation: the source of the API, MCP tools and CLI commands
  server/      REST, MCP and permissions
  ui/          the parts the pages are made of
  worker/      publishes due posts and collects numbers, on a server or on Vercel
  app/         the app's pages and routes
public/        the public front page (landing.html)
cli/           the command line
migrations/    SQL migrations, applied automatically
```

Next.js, TypeScript, Postgres (Drizzle), Auth.js and the Claude API.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Security issues: [SECURITY.md](SECURITY.md).

## License

[GNU Affero General Public License v3.0](LICENSE). You can use, change and self-host WePosted. If you run a modified version as a service for others, you must share your changes with its users under the same license.
