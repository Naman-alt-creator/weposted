# API, CLI and MCP

Each action is defined once, in `src/ops/`. That definition becomes a REST endpoint, an MCP tool and a CLI command:

| Operation | REST | MCP tool | CLI |
|---|---|---|---|
| `posts.create` | `POST /api/v1/posts` | `posts_create` | `weposted posts create` |
| `posts.adapt` | `POST /api/v1/posts/{id}/adapt` | `posts_adapt` | `weposted posts adapt <id>` |
| `analytics.best_times` | `GET /api/v1/analytics/best-times` | `analytics_best_times` | `weposted analytics best-times` |

The full list is on your server at `/api/v1/openapi.json` (for tools and code generators) and `/api/v1/operations` (what the CLI reads).

## Permissions

Send an API key as `Authorization: Bearer wep_...`. Keys hold one or more permissions:

- **read**: look at anything in the workspace
- **write**: create and edit drafts, use the AI, upload files, turn an approved post back into a draft
- **publish**: approve and publish, retry, and edit posts that are already approved

One person's keys and agents can make 120 calls a minute together. After that, calls get status 429 until the minute is over. `WEPOSTED_CALLS_PER_MINUTE` changes it on your own server, and 0 turns it off.

## Signing in from an AI agent

The MCP server at `/api/mcp` also takes a browser sign-in, so an agent needs no key. It follows the MCP authorization spec: OAuth 2.1 with PKCE (S256), public clients, dynamic client registration and rotating refresh tokens. Everything is announced at `/.well-known/oauth-protected-resource/api/mcp` and `/.well-known/oauth-authorization-server`.

The person picks what the agent may do. Publishing starts switched off, and an agent without it doesn't see the publishing tools. Access lasts an hour and is renewed by the agent. Connected agents are listed in Settings, under Developer, where one click ends them.

Connecting accounts and managing keys can only be done by a signed-in person, so a leaked key can't create more keys.

## The usual flow

`analysis.start` takes a website and does the rest: it writes the strategy, checks the site and starts the agents. With `wait` it checks the site now and writes the strategy when you call it again without a link, so you can ask for goals first. `analysis.get` shows each step while it runs, which takes a few minutes. What the agents draft is in `feed.list`. `feed.approve` schedules a post, `feed.done` ticks off something you did yourself, and `feed.skip` drops it.

To write one post yourself:

1. `posts.create` saves the original.
2. `posts.adapt` writes a version for each platform. It never replaces a version someone edited unless `overwrite` is true. To post your own words unchanged, use `versions.create` instead. That uses no AI draft, and the version follows the original until someone edits or approves it.
3. Review. Each version has `ready`, `lengths` and `issues`. A `block` issue stops publishing. A `warn` issue, such as a number that isn't in the original, is for a person to judge.
4. `versions.update` edits one version.
5. `posts.approve` with mode `at`, `queue` or `now`.

`agents.list` shows the agent of each connected channel. `agents.update` gives it an instruction, which can last until a day (`until`) or take the place of one for every channel (`instead`). `agents.sample` writes a sample post under its instructions, using one AI draft and saving nothing. `chats.send` asks WePosted or one agent a question; `chats.accept` keeps a draft or a rule it suggested. A chat can only be read by the person who started it and their own API keys.

`seo.check` reads the brand's website and lists what to fix, without using an AI draft. `seo.speed` has Google time the home page on a phone and a computer, if the server has a `PAGESPEED_API_KEY`. `geo.check` asks an AI with live web search the tracked questions. `reddit.find` looks for threads and `reddit.reply` drafts an answer; nothing is ever posted to Reddit. `articles.write` writes an article for the brand's own site, `articles.refresh` brings a live page up to date, and `articles.publish` gets it ready for a connected blog. Questions, articles, replies and searches have their own amounts in each hosted plan. `schedules.set` says how often an agent works by itself. `articles.share` turns it into a post, and `posts.adapt` then writes a version per channel. These can take a minute or two, so give your client a long timeout.

Version status: `draft`, `scheduled`, `publishing`, then `published`, `failed`, or `needs_action` when a person must publish it themselves (platforms that don't let apps publish).

**`failed` with code `uncertain`** means the platform never confirmed. The post may be live, so WePosted won't retry by itself. Look at the platform, then call `versions.mark_published`, or `versions.retry` with `notLive: true`.

Times such as `2027-01-05T09:00` are in the workspace's timezone. Add `Z` or an offset for an exact time.

Errors look like `{ "error": { "code": "invalid", "message": "...", "details": [...] } }`.

## Uploading files

`POST /api/v1/media` as multipart form data with `file` and optionally `alt`, or `weposted media upload photo.png --alt "..."`. `media.import` takes a public web address.

Some hosts limit request sizes (Vercel: 4.5 MB). For larger files, `POST /api/v1/media/uploads` with `{ "bytes": 12345678 }`. If the answer has a `url`, `PUT` the file there, then `POST /api/v1/media/uploads/finish` with `{ "ticket", "name", "alt" }`. If `url` is null, use the form above. The app and the CLI do this for you.

## Adding an operation

Add an `op({ ... })` to a file in `src/ops/`. That's all: checks, help, permissions, REST, MCP and CLI follow from it. Choose the scope with care, set `destructive` when something can't be undone, and write the summary for someone who can't see the app, because AI assistants rely on it.
