# Changes

What's new for people who run WePosted, newest first. Back up before you update. New tables and columns are added when the app starts.

## 31 December 2026, third update

**New**
- A model for each kind of work. New posts, articles, strategy and code use the strong one. Channel versions, chat and checks use the light one, at about a tenth of the price. `WEPOSTED_MODEL_POSTS`, `_ARTICLES`, `_STRATEGY`, `_CODE`, `_REPLIES`, `_VERSIONS` and `_CHAT` change that, also to a model from your other AI service

**Changed**
- New prices and amounts for the version we host: Starter is $59 a month and Pro is $149
- The plans no longer include X posts with a link, because X charges over ten times more for them. Through your own X app you can still post them, without a limit
- On a server that charges, the numbers of an X post are read once, three days after it goes out

**Fixed**
- Settings under Plan shows everything a plan includes again

## 31 December 2026, second update

**New**
- A calmer app: more space, fewer boxes, one simple sidebar
- Setup is three screens with one question each: your website, what your marketing should do and what you'd like to post. It reads your site while you answer
- Bluesky, Mastodon, Dev.to and Product Hunt, each with its own agent. Planned weeks leave out Dev.to and Product Hunt
- Say what your role is, how big your team is and where your customers are, in Settings under Brand voice
- A simpler sign-in page
- A wider chat. Type @ to talk with one agent, add your notes as a text file, and see what is connected without leaving it
- The marketing strategy now covers who to win first, what to tell them, what makes them hesitate, where to spend your time and the first four weeks
- The site audit shows your score over time, how fast your pages answer, what a shared link looks like, the profiles your home page links to and the files crawlers look for
- Test how fast your home page is on a phone and a computer, if the server has a `PAGESPEED_API_KEY`

**Changed**
- Darker backgrounds, clearer edges on fields, and one colour for each state of a post: draft, needs you, coming up, published and did not go out
- The same gaps, corners and widths on every screen, and one bright button at a time
- The AEO agent opens with its results. Your questions are behind "Change questions"
- Home shows a planned post once, with all its channels, below the drafts that need you
- TikTok is no longer offered. An account you connected earlier keeps working
- A post whose time has passed now says it goes out at the next free time
- The audit no longer calls it a problem when private pages are kept out of search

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
