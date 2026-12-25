# Adding a platform

A platform is one file in `src/platforms/` that describes its rules and how to connect, publish and read numbers. Add it to the list in `src/platforms/index.ts` and it works everywhere: adaptation, checks, scheduling, calendar, analytics, the API, MCP and CLI. No database change is needed.

## The adapter

See `Platform` in `src/platforms/types.ts`. `src/platforms/x.ts` is a good example.

- **Rules:** formats, `maxText` (a format can have its own), how text is counted, media types and sizes. WePosted checks these before anything is scheduled.
- **`brief`:** what a good post looks like there, for the AI writer.
- **`advice`:** what the channel's agent knows beyond the limits: how the feed works and what does well. Put the platform's own page in `from` when it says so itself, and leave `from` out when it's only common practice. People see both on the agent's page.
- **`connect`:** see the patterns below.
- **`settings`:** choices a post needs beyond its text, as a Zod object. Required ones block publishing until set. Give `choices` for lists that come from the account, such as boards. A new post starts with the choices of the last one on that account. List the ones that must be made afresh every time in `askEachTime`.
- **`publish(c)`:** wrap uploads in `c.step` and the call that makes the post public in `c.commit`, with `commit: true` on the request. This is what stops a post from going out twice. Read files before `c.commit`, so a failure there is never mistaken for a post that may be live. If the platform later says the post never went out, call `c.forget`.
- **Icon:** put an SVG at `public/platforms/<id>.svg`: a 24 by 24 tile with rounded corners (`rx="5.5"`), filled with the brand's colour, and its mark on top. Then add the id to `PLATFORM_ICONS` in `src/ui/icons.tsx`. Without one, the first letter of the name is shown.
- **`group`:** where it sits in the list of channels: `social`, `blog`, `community` or `other`.
- **`publishing: "assisted"`** for platforms without a publishing API.

Use `call()` for requests, so errors, timeouts and retries are handled the same way everywhere. For an address a person typed in, pass `userHost: true`: it refuses private networks.

`tests/contract.test.ts` checks every adapter automatically. Add a test like those in `tests/channels-keys.test.ts` and `tests/channels-signin.test.ts`, which use the pretend internet in `tests/channel-kit.ts`.

## Connection patterns

| Pattern | How | Tested with |
|---|---|---|
| Sign-in | `connect.type: "oauth"` | LinkedIn, X, Threads, Pinterest |
| One sign-in, several places to post | `destinations()` returns more than one, and the person picks | Facebook, LinkedIn Pages, Tumblr, `pages` in `tests/fixtures.ts` |
| Many separate servers | `perServer`: ask for the server, register an app there | Mastodon, `servers` |
| Key, app password, bot token or webhook | `connect.type: "fields"` | Bluesky, Ghost, Telegram, Webhook, `keys` |

## What exists

See [Channels](CHANNELS.md).

## When a new pattern is needed

If a platform doesn't fit, extend `Platform` with an optional field and add a pretend platform for it to `tests/fixtures.ts`, rather than naming the platform in shared code.
