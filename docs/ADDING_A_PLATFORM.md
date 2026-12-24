# Adding a platform

A platform is one file in `src/platforms/` that describes its rules and how to connect, publish and read numbers. Add it to the list in `src/platforms/index.ts` and it works everywhere: adaptation, checks, scheduling, calendar, analytics, the API, MCP and CLI. No database change is needed.

## The adapter

See `Platform` in `src/platforms/types.ts`. `src/platforms/x.ts` is a good example.

- **Rules:** formats, `maxText` (a format can have its own), how text is counted, media types and sizes. WePosted checks these before anything is scheduled.
- **`brief`:** what a good post looks like there, for the AI writer.
- **`connect`:** see the patterns below.
- **`settings`:** choices a post needs beyond its text, as a Zod object. Required ones block publishing until set. Give `choices` for lists that come from the account, such as boards.
- **`publish(c)`:** wrap uploads in `c.step` and the call that makes the post public in `c.commit`, with `commit: true` on the request. This is what stops a post from going out twice.
- **Icon:** put a square SVG at `public/platforms/<id>.svg` and add the id to `PLATFORM_ICONS` in `src/ui/icons.tsx`. Without one, the first two letters of the name are shown.
- **`publishing: "assisted"`** for platforms without a publishing API.

Use `call()` for requests, so errors, timeouts and retries are handled the same way everywhere. For an address a person typed in, pass `userHost: true`: it refuses private networks.

`tests/contract.test.ts` checks every adapter automatically. Add a test with a pretend network like those in `tests/platforms.test.ts`.

## Connection patterns

| Pattern | How | Tested with |
|---|---|---|
| Sign-in | `connect.type: "oauth"` | LinkedIn, X, Instagram, Threads |
| One sign-in, several places to post | `destinations()` returns more than one, and the person picks | `pages` in `tests/fixtures.ts` |
| Many separate servers | `perServer`: ask for the server, register an app there | `servers` |
| Key, app password, bot token or webhook | `connect.type: "fields"` | `keys`, Substack |

## Planned platforms

A starting point, **not verified against each platform's current rules**. Read the official documentation first: some restrict or don't offer publishing, and those become `assisted`.

| Platform | Likely pattern | Also likely to need |
|---|---|---|
| Facebook | Several places (Pages) | |
| Google Business Profile | Several places (locations) | Post type setting |
| YouTube, TikTok | Sign-in | Title, visibility and audience settings |
| Pinterest | Sign-in | Board setting with live choices |
| Reddit | Sign-in | Subreddit and flair settings, title |
| Slack | Several places (channels) | |
| Discord | Webhook or bot token | Channel |
| Telegram | Bot token | Chat |
| Bluesky | App password | Its own way of marking links in text |
| Mastodon | Many servers | Server's own text limit |
| Lemmy | Many servers, with a login | Community setting, title |
| Warpcast (Farcaster), Nostr | Keys | Signing posts, which may need a library |
| WordPress, Listmonk | Key and server address | Category or list settings |
| Dev.to, Hashnode, Medium | Key | Title, tags, and the original's address |
| Twitch, Kick, VK, Dribbble | Sign-in | |
| Whop, Skool, MeWe | Check for a publishing API first | Possibly `assisted` |

## When a new pattern is needed

If a platform doesn't fit, extend `Platform` with an optional field and add a pretend platform for it to `tests/fixtures.ts`, rather than naming the platform in shared code.
