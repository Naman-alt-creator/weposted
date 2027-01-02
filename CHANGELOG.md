# Changes

What's new for people who run WePosted, newest first. Back up before you update. New tables and columns are added when the app starts.

## 2 January 2027, eighth release

**Fixed**
- Channel versions could open with the post's working title instead of its own first line. The title is now kept apart, and a version that still opens with it is written again

**Changed**
- Each example has another kind of business or person than the latest ones
- The editor sends back a first line that is a general truth, a summary or an instruction
- A post that ends with your closing line has no second line about what you make

## 2 January 2027, seventh release

**New**
- Post ideas start from what your readers are after in the end, such as their first customers, and not only from how to run a tool. At least half of the helpful ideas are about that, and they are used first
- The writer tries three first lines and starts the post with the best one

**Changed**
- A helpful post about choosing or running a tool like yours now counts as being about the product, so it shares the same one in five
- New strategies pick topics from your customers' own work. At most one is about the product. A strategy you already have keeps its topics until you change them
- The editor sends back a flat first line and an example that is mentioned but not shown. A post with both is set aside

## 2 January 2027, sixth release

**New**
- Posts that help no longer all look alike. They take turns: a worked example, a straight answer, steps, a common mistake and a point of view. Only one of the five is a list
- Ideas that help come with a made-up case, and the post shows it being done

**Changed**
- The editor also asks whether the post shows its advice on an example, and whether a line about the company belongs there
- Planned posts are a single post on X, which charges for each one. Ask for threads in the X agent's instructions to get them back
- Versions keep the form of the original: no added lists, closing questions or lines about the company
- Lessons from your edits no longer turn into one layout for every post

**Fixed**
- The fact check no longer rewords the closing line you set for your brand. Posts keep it word for word

## 2 January 2027, fifth release

**New**
- Post ideas start from what your readers ask: the buyer questions and doubts in your strategy, and searches from Search Console when it is connected. Before, every idea had to rest on a line from your own website, so every post was about the product. Now at most one in five is
- An editor reads each planned draft after the fact check. A draft that teaches nothing, or that anyone could have posted, is written once more. If it is still weak, it is set aside in the Agents Feed with the reason, and you can edit it, use it anyway or skip it (`feed.use`)

**Changed**
- Ideas on the Strategy page show what they are for and what they teach
- What is said about your company still has to be on your pages. General advice no longer needs a source there, but findings and statistics do

## 2 January 2027, fourth release

**New**
- Nine free tools at [/tools](https://weposted.app/tools), for anyone and without an account: a UTM builder, a LinkedIn text formatter, an engagement rate calculator, a character counter that splits threads, an Open Graph checker, a robots.txt checker, a schema markup generator, a LinkedIn post preview and an llms.txt generator. They work in the browser. Three of them have the server open the page someone asks about: at most 10 a minute from one address, and nothing is kept
- The tools are in the menu under Resources

**Changed**
- The privacy page says what the free tools do with what you type

## 2 January 2027, third release

**Changed**
- New headline on the front page, the sign-in page and the share picture: “Your AI growth team for content, social media and organic distribution”

## 2 January 2027, second release

**Changed**
- The agents have their own section on the front page, under the demo: eight for social and four for organic, each with a line on what it does and a link

## 2 January 2027

**Changed**
- Articles for Dev.to follow [DEV's rules for articles AI helped write](https://dev.to/guidelines-for-ai-assisted-articles-on-dev). What an agent wrote ends with a line that says AI helped, which you can change before you approve. Text you send as it is stays unchanged
- The Dev.to agent writes a useful article without a pitch or links to your product. Before, it mentioned the product once
- The post window shows DEV's rules beside the Dev.to version, with a link to them
- An article from the Writer agent no longer goes to Dev.to straight from its own page. You review the Dev.to version first, because the article was written for your own site

## 1 January 2027, eighth release

**New**
- From 27 January the front page shows WePosted's Product Hunt badge. It comes through your own server, so visitors' browsers don't call Product Hunt

## 1 January 2027, seventh release

**Changed**
- Plans bought in Dodo's test mode stop counting once `DODO_PAYMENTS_MODE` is `live`, so nobody keeps a plan they never paid for, and whoever tried one out can buy a real one
- weposted.app says how to ask for an account. That sentence goes away by itself once sign-in is open to everyone

## 1 January 2027, sixth release

**New**
- The payment setup can put the plans under one of several brands in your Dodo account, with `DODO_PAYMENTS_BRAND_ID`

**Fixed**
- Moving to a bigger plan says so when the bank is still working on the payment, instead of showing an error
- An account without limits that also has a plan shows that plan's price, not $0

## 1 January 2027, fifth release

**New**
- "Use my text as it is" in the post window: your own words go to every channel unchanged, without using an AI draft. Until you approve them, they follow what you change
- The Post button in a channel's preview works before an agent has written anything
- After you approve, the message says when the post goes out

**Fixed**
- A picture added after the versions were written is now in every draft, instead of being left out. Approved posts stay as you approved them, and the window says so when you change the original afterwards
- What stops a post from going out is said above its preview

## 1 January 2027, fourth release

**New**
- Server status, for whoever runs the server: whether posts and background work are on time, this month's AI cost, and the errors of the last 30 days. You get a notification when something new breaks, for example when the OpenAI account is out of credit. It needs `WEPOSTED_OWNER_EMAIL`
- `/api/health` also says whether the hourly work runs
- On a server that charges, files have a limit: 5 GB on Starter, 10 GB on Pro and 100 MB without a plan
- On a server that charges, up to 50 people a day can draft a strategy before choosing a plan. `WEPOSTED_FREE_A_DAY` changes it

**Fixed**
- One hourly task that fails no longer keeps the others, or anyone's post, from running
- A network that is out of credit for posting says so, instead of a code
- Text pasted with invisible zero characters is saved, instead of failing
- Finished background jobs and old notices are cleared, so the database stays small

## 1 January 2027, third release

**Changed**
- The first research asks about the brand's own buyer and looks in forums and on review sites first. Where those say too little, it searches the rest of the web. At most about $0.08 for each brand
- A strategy names the narrowest customer your pages describe first, and never adds one because other sites talk about them

## 1 January 2027, second release

**New**
- Posts from your releases. When you publish a release on GitHub, a post about it is waiting in the Agents Feed. It starts by itself where GitHub is connected from now on. If you connected earlier, switch it on on the Coding agent's page
- New versions of pages that lose clicks. With Search Console connected, the Writer agent takes on the page that lost the most, once a week at most. Switch it off on the SEO agent's page
- SEO checks read up to 200 pages, and up to 10 competitors are watched
- On a server that charges, people on Pro can use their own OpenAI key, without limits on AI work. OpenAI bills them
- Wider first research with an optional `TAVILY_API_KEY`: what others say about the brand, what its buyers struggle with, how they choose, and what competitors' own pages say, with prices. It lists the pages it read. About $0.07 for each brand
- You stay signed in for as long as you open the app at least once in 90 days. The website shows **Open WePosted** when you are

**Changed**
- On a server that charges, the additions above come with Pro. Starter keeps 50 pages and 3 competitors

## 1 January 2027

**Changed**
- New prices and amounts for the version we host. Starter is $109 a month, with 60 drafts, 60 X posts, 10 articles, 20 Reddit replies, 20 tracked questions, 10 pictures and 6 pull requests. Pro is $199, with 90 drafts, 90 X posts, 30 articles, 60 Reddit replies, 30 tracked questions, 30 pictures and 30 pull requests
- The GEO agent can track up to 30 questions, up from 25
- The Queue is now a list in the Calendar. The old address leads there
- The AEO agent is part of the SEO agent, on its own tab. The API keeps its names
- When an agent has used the month's amount, it says so once
- The GEO agent asks twice a month instead of every week, and so does the check of what your pages answer. Agents set to every week change by themselves
- The Reddit agent reads a community's rules once and remembers them for three months
- On a server that charges, the GEO agent asks only the AI that writes. On your own server nothing changes
- One draft covers up to 8 channels on a server that charges

**Resting**
- Instagram. An account you connected keeps working. To offer it again, move it from `RESTING` to `PLATFORMS` in `src/platforms/index.ts`
- Approval links. `WEPOSTED_APPROVAL_LINKS=true` switches them back on, with their API operations. Without it, links you sent stop opening

**Removed**
- Templates, posting sets, content pillars and signatures, with their API operations. Nothing is deleted from your database, and an account download still includes them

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
