# Channel plan

Which channels WePosted has, and which come next. To build one, start with [Adding a platform](ADDING_A_PLATFORM.md).

The notes on channels that aren't built yet are a starting point, **not checked against each platform's current rules**. Read the official documentation first: some restrict publishing or don't offer it.

## Wave 1: ready

| Channel | Connects with | Needs an app of your own |
|---|---|---|
| LinkedIn (personal profile) | Sign-in | Yes |
| X | Sign-in | Yes, and X charges per use |
| Threads | Sign-in | Yes, with Meta's review for public use |
| Bluesky | App password | No |
| Mastodon, any server | Sign-in on that server | No |
| [Webhook](WEBHOOK.md) | Address, with an optional signing secret | No |

Until a channel below is built, a webhook can reach it through Zapier, Make or n8n.

## Wave 2: open for contributions

Free to use, with a key or token and no long review. Each is one file and one test. **Hashnode, Dev.to, Ghost and Lemmy are good first contributions.**

| Channel | Connects with | What a post there needs |
|---|---|---|
| **Dev.to** | API key | Title, tags, the original's address |
| **Hashnode** | Personal access token, GraphQL | Title, tags, which publication |
| **Ghost** | Admin API key, signed as a JWT | Title, and the site's own address |
| **Lemmy** | Login on the person's server | Title, and a community setting with live choices |
| Discord | Webhook address or bot token | A channel |
| Telegram | Bot token | A chat or channel |
| Slack | Webhook address or sign-in | A channel |
| WordPress | Application password | Title, categories, and the site's own address |
| Medium | Integration token | Title. Check first whether Medium still gives out new tokens |
| Reddit | Sign-in | Subreddit, flair and title. Each community has its own rules, so consider `assisted` |
| Nostr | Private key, or NIP-07 in the browser | Signing every post. A private key can't be replaced if it leaks, so prefer NIP-07 |

## Wave 3: later

These need the platform's approval, regular upkeep, or both.

| Channel | Connects with | Watch out for |
|---|---|---|
| LinkedIn company pages | Sign-in, Community Management API | Needs LinkedIn's approval |
| Instagram | Sign-in | Written in `src/platforms/instagram.ts`, not offered yet. Needs Meta's review |
| Facebook Pages | Sign-in | Needs Meta's review. Several places per sign-in |
| YouTube Shorts | Sign-in | Google's verification, daily quota, large uploads |
| TikTok | Sign-in | An audit before posts can be public |
| Pinterest | Sign-in | Board setting with live choices |
| Google Business Profile | Sign-in | Needs Google's approval. Several places per sign-in |
| Substack | Nothing | Written in `src/platforms/substack.ts`, not offered yet. It has no publishing API, so the person pastes the text. WePosted won't automate it with someone's cookies |
| Beehiiv | API key | API access may need a paid plan |
| Tumblr | Sign-in | |
| Dribbble | Sign-in | |
| Product Hunt | Sign-in, GraphQL | Check first what apps may post |
| GitHub Discussions | GitHub app or fine-grained token | Repository and category settings |

`instagram.ts` and `substack.ts` stay tested. Adding either to the list in `src/platforms/index.ts` offers it again.
