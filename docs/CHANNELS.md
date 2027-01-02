# Channels

WePosted focuses on 8 channels. LinkedIn is the only one that has published a real post so far. **Every channel marked "test servers" was written from the platform's documentation and tested against a pretend server, never with a real account.** If you use one, tell us what happened in an issue.

To add another, see [Adding a platform](ADDING_A_PLATFORM.md).

## The 8 channels

The most valuable first. Fixes, new formats and trials with real accounts go to these. The order is `PLATFORMS` in `src/platforms/index.ts`.

1. LinkedIn
2. X
3. Facebook Pages
4. Reddit
5. Bluesky
6. Mastodon
7. Dev.to
8. Product Hunt

Planned weeks leave out Dev.to and Product Hunt: an article or a launch is written when you ask for one.

Articles from the Writer agent can also go to WordPress, Webflow, Wix, HubSpot, Ghost, Dev.to and Hashnode. If they are Markdown files in a GitHub repository, connect it as described in [Coding agent](CODING_AGENT.md) and WePosted proposes each one in a pull request.

Dev.to has [rules for articles AI helped write](https://dev.to/guidelines-for-ai-assisted-articles-on-dev), read on 2 January 2027. They must say so, have their facts checked, and may not promote a business, including your own. So WePosted ends every Dev.to version an agent wrote with "This article was written with the help of AI.", which you can change before you approve. Its agent writes without a pitch or links to your product. An article from the Writer agent was written for your own site, so you review its Dev.to version first and take out what sells. Text you send as it is stays as it is: if AI helped with it, add the line yourself.

The rest of this page covers everything there is code for. The others are finished and tested, but the app doesn't offer them. An account connected earlier keeps working. To offer one on your own server, move it from `RESTING` to `PLATFORMS`.

## Works with a key or an address

Nothing to set up on the server.

| Channel | What the person gives | Good to know | Tried with |
|---|---|---|---|
| Bluesky | App password | | Test servers |
| Mastodon, any server | Sign-in on that server | | Test servers |
| [Webhook](WEBHOOK.md) | Address, with an optional signing secret | | Test servers |
| Dev.to | API key | Up to 4 tags. Articles AI helped write say so | Test servers |
| Hashnode | Access token | Publishing from other apps needs the blog's Pro plan | Test servers |
| Ghost | API URL and Admin API key | Posts go on the site and are not emailed | Test servers |
| WordPress | Site address, username, application password | The site must use https | Test servers |
| Webflow | Site token, and the collection when its name isn't obvious | Fills in the name, address, text, summary and picture. Other required fields must be made optional first | Test servers |
| Wix | Site ID and API key | Posts as the author of the newest post, so there must be one. Pictures aren't sent | Test servers |
| HubSpot | Access token with the `content` scope | Asks which blog or author when there are several | Test servers |
| Beehiiv | API key | Needs a paid plan with the posts API. Goes on the web only, unless the person chooses email for that post | Test servers |
| Lemmy, any server | Username and password, used once and not kept | The person chooses a community for each post | Test servers |
| Discord | Webhook URL | Can't ping anyone | Test servers |
| Slack | Incoming webhook URL | Connecting posts one short test message | Test servers |
| Telegram | Bot token and the channel's name | The bot must be an administrator there. Files up to 50 MB | Test servers |
| Farcaster | Neynar API key and an approved signer | Posts go through Neynar, which has its own prices. Pictures are shown from your WePosted server | Test servers |
| Whop | Account API key | Posts in one forum of your Whop | Test servers |
| Listmonk | Address, API username and token | Sends an email to the list the person chooses for each post. It can't be taken back | Test servers |
| GitHub Discussions | Access token and repository | Discussions must be switched on | Test servers |
| Nostr | A `bunker://` link from a signer app | WePosted never sees the private key. The signer must be online when a post goes out. Needs Node.js 22 | Test servers |

## Needs an app of your own

Whoever runs the server registers an app with the network, adds the redirect address `{WEPOSTED_URL}/api/connect/{id}/callback` and puts its ID and secret in `.env`. Until then the channel shows as not set up yet.

| Channel | `id` and `.env` prefix | What the network asks for | Tried with |
|---|---|---|---|
| LinkedIn profile | `linkedin`, `LINKEDIN_` | Two products added to the app | A real account |
| X | `x`, `X_` | Prepaid credit: X charges per use | Connected, not posted |
| Threads | `threads`, `THREADS_` | Meta's review for public use | Test servers |
| LinkedIn Pages | `linkedinpages`, `LINKEDIN_PAGES_` | A second app, approved for the Community Management API | Test servers |
| Instagram | `instagram`, `INSTAGRAM_` | A professional account, and Meta's review for public use | Test servers |
| Facebook Pages | `facebook`, `FACEBOOK_` | Meta's review for public use. Personal profiles can't be used | Test servers |
| TikTok | `tiktok`, `TIKTOK_` | An audit. Until then posts are visible only to the person. Photo posts need your domain verified | Test servers |
| YouTube Shorts | `youtube`, `YOUTUBE_` | Google's verification. Until then uploads may stay private | Test servers |
| Google Business Profile | `googlebusiness`, `GOOGLE_BUSINESS_` | Google's approval for its Business Profile APIs | Test servers |
| Pinterest | `pinterest`, `PINTEREST_` | Pinterest's approval before Pins are public | Test servers |
| Tumblr | `tumblr`, `TUMBLR_` | A registered app | Test servers |
| Dribbble | `dribbble`, `DRIBBBLE_` | A registered app, and an account that may upload shots | Test servers |
| Twitch | `twitch`, `TWITCH_` | A registered app. Posts are messages in your own chat | Test servers |
| Kick | `kick`, `KICK_` | A registered app. Posts are messages in your own chat | Test servers |

`TIKTOK_ANALYTICS=true` asks for TikTok's numbers too. Set it only if your app was granted `user.info.stats` and `video.list`. TikTok's rules were read from a public copy of its documentation, so check them again before you apply. Its audit also looks at the posting screen, for example for a sentence about music rights, which WePosted doesn't show yet.

## You paste it

These have no way for apps to publish, or a site's rules make it a bad idea. WePosted writes the post, reminds the person at the chosen time and opens the right page. It won't automate them with someone's cookies.

| Channel | Why |
|---|---|
| Medium | It no longer gives out new keys |
| Reddit | It approves apps one by one, and every community has its own rules |
| Product Hunt | Launches can't be submitted by apps |
| Substack | It has no publishing API |
| Skool | It has no public API, and its Zapier app can't post |
| VK | It lets apps post only in exceptional cases, after asking by email |
| MeWe | Its API is a beta with limited places |
