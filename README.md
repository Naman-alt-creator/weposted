# WePosted

[![CI](https://github.com/Naman-alt-creator/weposted/actions/workflows/ci.yml/badge.svg)](https://github.com/Naman-alt-creator/weposted/actions/workflows/ci.yml) [![Docker](https://github.com/Naman-alt-creator/weposted/actions/workflows/docker.yml/badge.svg)](https://github.com/Naman-alt-creator/weposted/actions/workflows/docker.yml) [![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue)](LICENSE)

**Your AI growth team for content, social media and organic distribution.** Open source, and yours to run.

Add your website. In a few minutes it writes your strategy, checks your site for Google and AI answers, and puts its agents to work. Posts, articles, Reddit replies and site fixes land in one feed, with new drafts every day. You approve, edit or skip them. Nothing goes out without your approval.

![The home page in WePosted: the strategy files, the scores of the site, the first drafts and a chat beside them](docs/images/home.png)

[Try it](#try-it-on-your-computer) · [Run it on a server](#run-it-on-a-server) · [What works](#what-works) · [Channels](#channels) · [API, CLI and MCP](#command-line) · [Docs](#docs) · [Contribute](CONTRIBUTING.md)

**Who it's for:** solo founders and small teams with a website, who know they should post and keep putting it off. It also suits a young SaaS company before its first marketing hire, and consultants who want to be on LinkedIn and X without giving it their week. It works for one person and one brand, so it isn't made for agencies.

> **Status: early.** The app, API, command line and MCP server work, and every change is tested. LinkedIn has published a real post. The other channels have only been tried against pretend servers so far. For the version we host at [weposted.app](https://weposted.app), we add new accounts one by one for now. You can run your own today.

## Try it on your computer

You need [Node.js](https://nodejs.org) 20.9 or later. No database, account or AI key.

```bash
git clone https://github.com/Naman-alt-creator/weposted.git
cd weposted
npm install
cp .env.example .env
node -p "crypto.randomBytes(32).toString('hex')"    # paste what it prints after AUTH_SECRET= in .env
npm run dev
```

Open http://localhost:3000, choose **Log in**, then **Continue as dev user**.

- **Try publishing safely:** set `WEPOSTED_SANDBOX=true` in `.env` and add a test account. It goes through every step and publishes nothing.
- **Get real writing:** add `ANTHROPIC_API_KEY` or `OPENAI_API_KEY` to `.env`. Without one, texts come from simple templates. Claude writes with `claude-opus-5-6`, which needs an Anthropic organization with 30-day data retention. OpenAI writes with `gpt-6.1-terra`. Channel versions, chat and checks use a lighter model, and `.env.example` shows how to give each kind of work its own. With both keys, `WEPOSTED_AI=claude` or `openai` picks one.

Start the server again after you change `.env`.

## Run it on a server

You need [Docker](https://docs.docker.com/get-started/get-docker/) and about 4 GB of memory for the first build.

```bash
git clone https://github.com/Naman-alt-creator/weposted.git
cd weposted
cp .env.example .env
```

Fill in three lines in `.env`:

```bash
AUTH_SECRET=             # 32 or more random characters: openssl rand -hex 32
WEPOSTED_OWNER_EMAIL=    # your email
WEPOSTED_OWNER_PASSWORD= # 12 or more characters
```

Then start it, and open http://localhost:3000:

```bash
docker compose up -d --build
```

That's the app, the worker that publishes, and a Postgres database. Every feature is included, with no monthly limits and nothing to pay us. You pay for your server, your AI key, and X if you post there.

[Running WePosted on your own server](docs/SELF_HOSTING.md) has the rest: your own domain with https, connecting channels, updates and backups. [Vercel](docs/VERCEL.md) works too.

## What works

| | |
|---|---|
| **Smart crossposting** | One original becomes a native version per platform, with its own format, length, hook and call to action. Numbers, links, mentions or claims that aren't in your original are flagged |
| **An agent per channel** | The LinkedIn agent, the X agent and so on. Each knows its platform's formats, limits and what the platform itself says about its feed, with a link to where it says so. It follows the rules you give it and writes every version for its channel |
| **Reddit agent** | Finds threads where you could help with web search, reads the community's rules, and drafts a reply that says who you are. You post it from your own account |
| **SEO agent** | Reads up to 200 pages of your website every day, puts the two most important fixes first with lines to paste, and writes titles and descriptions if you ask. Keeps your score over time, and shows the pages up to ten competitors add. Also checks whether your pages answer up to 10 questions people ask, quotes the answers it finds, writes the missing ones from facts on your site, and says what only you can add. [Connect Google Search Console and Analytics](docs/GOOGLE.md) to see your clicks, positions and visits |
| **GEO agent** | Asks an AI with live web search up to 30 questions your buyers might ask, twice a month, without saying who wants to know. Scores how often you are named, for each AI that has a key, and shows who was named instead, how it described you and which pages it read. Writes two changes a day for your pages, ready to paste. Makes an llms.txt. Checks which AI crawlers your robots.txt lets in |
| **Writer agent** | Writes articles for your site, each for one search, from your own pages and notes, with links to your other pages and a picture. When you ask, or by itself up to once a day. Claims that aren't on your pages are flagged. Updates old pages, writes a new version of a page that loses clicks in Google, rewrites one part, and publishes after you've read it: to WordPress, Webflow, Wix, HubSpot, Ghost, Dev.to or Hashnode, now or at a set time, or as a pull request on GitHub, and your channels' agents can write posts about it |
| **Coding agent** | Reads your website's code on GitHub, fixes up to five things the agents above found, and opens one pull request with a reason for every change. It never merges, and it leaves settings, secrets, workflows and tests alone. Each release you publish on GitHub also becomes a post to approve. [How to set it up](docs/CODING_AGENT.md), or copy the same fixes for your own coding tool |
| **Chat** | It sits beside every page. Ask about your plan or results, type @ to talk with one agent, or add your notes as a text file. It suggests drafts and rules. You decide which to keep, and nothing goes out from the chat |
| **AI writing** | Generate, rewrite, improve, shorten, expand, hooks, captions, hashtags, in your brand voice |
| **Ideas from your work** | Paste release notes, or link a changelog or public GitHub repository, and get up to 5 post ideas. Each shows the lines it came from; ideas whose lines aren't in the source are dropped |
| **Strategy from your website** | Reads up to 5 public pages of your own website while you answer a few questions. You get who to win first, what to tell them, what makes them hesitate, where to spend your time, the first four weeks, topics and post ideas. The agents use it at once, and you can change every line |
| **A planned week** | Picks ideas, writes each one for every connected channel and gives it one of your weekly posting times. You read the week and approve it in one go, or let it write new posts every day until five are waiting for you |
| **Posts that help first** | Most ideas start from what your readers are after, such as their first customers, or from something they ask: buyer questions, doubts from your strategy, and searches from Google Search Console when it is connected. At most one in five is about the product. They take turns between a worked example, a straight answer, steps, a common mistake and a point of view, so a week doesn't read like one post five times. Anything said about you is still checked against your pages |
| **An editor** | Reads every planned draft after the fact check. Would a reader learn something? Could anyone else have posted it? Does the first line make a reader stop? Does it show its advice on an example? A weak draft is written once more, and if it stays weak it is set aside with the reason. You can edit it, use it anyway or skip it |
| **Learns from your edits** | Once you've changed and approved three posts, it looks for what your changes have in common and follows that from then on. A preference needs at least two edits behind it. You can reword or remove any of them |
| **Learns from results** | Compares each post with your own average on that channel. With enough measured posts it leans toward the topics and times that did better. Until then it says there isn't enough to go on |
| **Weekly summary** | On Monday: what went out, its numbers next to the week before, the post with the most engagement and what didn't go out. In the app, not by email |
| **One brand, one account on each channel** | Each person has one brand, and each channel has one account and one agent, so it always writes in the same voice |
| **Timing** | A set time, the next of your weekly posting times, or now. One calendar for everything, by week, month or as a list |
| **Reliable publishing** | Interrupted posts continue where they stopped. If WePosted can't tell whether a post went out, it asks you instead of posting twice |
| **Analytics** | Views, likes, comments, shares, followers, platform comparison, top posts, and best times once you have at least 20 measured posts |
| **App** | What needs you today, a window for writing posts, calendar, analytics and an agent for each channel, on desktop and mobile |
| **Access** | REST API, MCP server and CLI, all built from one list of operations |

## Channels

| Channel | Publishing | Analytics |
|---|---|---|
| LinkedIn | Posts, images, video, document carousels | Needs a separate LinkedIn approval |
| X | Posts, threads, images, GIFs, video | Yes. X charges for posting and reading |
| Bluesky, Mastodon | Posts, threads, images, video. Tested only against pretend servers so far | Likes, comments, shares |
| Dev.to | Articles, with your API key and a line that says AI helped. Tested only against pretend servers so far | Views, likes, comments |
| Facebook Pages | Yes, once Facebook has approved your app. Tested only against pretend servers so far | Whatever the network shares |
| Reddit, Product Hunt | WePosted writes it, you paste it | No |

Articles can go to WordPress, Webflow, Wix, HubSpot, Ghost, Dev.to, Hashnode or a GitHub repository. LinkedIn, X and Facebook need an app of your own with that network. The others need nothing set up on the server. [Channels](docs/CHANNELS.md) says what each one asks for and what it has been tried with.

To connect one, create a developer app with that network, add the redirect address `{WEPOSTED_URL}/api/connect/{platform}/callback`, and put its ID and secret in `.env`. Good to know first:

- **LinkedIn** apps need "Share on LinkedIn" and "Sign In with LinkedIn using OpenID Connect". Most apps get 60 days of access, so people reconnect every two months.
- **X** charges for each use. Check its current prices.

**Not built yet:** email notifications, a comment inbox, video making, and file storage other than disk and Vercel Blob.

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

Give your AI agent the address `{WEPOSTED_URL}/api/mcp`. It opens WePosted in your browser, where you sign in and choose whether it may look, write or publish. There are [steps for 22 agents](https://weposted.app/mcp), such as ChatGPT, Claude and Codex.

Without a browser, send an API key as a Bearer token, or run it through the CLI:

```json
{ "mcpServers": { "weposted": { "command": "node", "args": ["/path/to/weposted/cli/weposted.mjs", "mcp"], "env": { "WEPOSTED_URL": "http://localhost:3000", "WEPOSTED_API_KEY": "wep_..." } } } }
```

Give an agent or a key the `publish` permission only if it may put posts live.

## Docs

| | |
|---|---|
| [Running it on your own server](docs/SELF_HOSTING.md) | Install, https, updates, backups, and what to check when something doesn't work |
| [Hosting on Vercel](docs/VERCEL.md) | Without a server of your own |
| [Channels](docs/CHANNELS.md) | What each network asks for, and what it has been tried with |
| [API, CLI and MCP](docs/API.md) | Permissions, the usual flow, uploads and limits |
| [Google Search Console and Analytics](docs/GOOGLE.md) | Your clicks, positions and visits inside the app |
| [The Coding agent](docs/CODING_AGENT.md) | Connecting GitHub |
| [Adding a platform](docs/ADDING_A_PLATFORM.md), [Webhook](docs/WEBHOOK.md) | Extending it |
| [Billing](docs/BILLING.md) | Only if you charge people for it |
| [Changes](CHANGELOG.md) | What's new, and what to do when you update |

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

Next.js, TypeScript, Postgres (Drizzle), Auth.js, and the Claude or OpenAI API. Without Docker, set `DATABASE_URL` and `WEPOSTED_INLINE_WORKER=false`, run `npm run build && npm start`, and `npm run worker` in a second terminal. The two must share `WEPOSTED_MEDIA_DIR`.

## Contributing

Bug reports, fixes and trials with real accounts are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) has the setup, and the [issues marked good first issue](https://github.com/Naman-alt-creator/weposted/labels/good%20first%20issue) are a place to start. Found a security problem? Please report it [privately](SECURITY.md).

## License

[GNU Affero General Public License v3.0](LICENSE). You can use, change and self-host WePosted. If you run a modified version as a service for others, you must share your changes with its users under the same license.
