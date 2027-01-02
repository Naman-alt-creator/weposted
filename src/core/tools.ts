// The free tools on /tools: what each page says. What they do is in src/core/tool-work.ts, and their screens are in src/ui/tools.
import { PLATFORMS } from "@/platforms";

type Pair = [string, string];
export type Tool = {
  id: string; name: string; /** What it does, in a few words. */ line: string;
  /** A channel's own icon, or one of ours in a colour. */ channel?: string; icon?: [name: "link" | "chart" | "image" | "shield" | "code" | "file", ink: "orange" | "violet" | "pink" | "blue" | "green"];
  title: string; about: string; h1: string; intro: string;
  /** Something to look up, when people come for it too. */ table?: { title: string; head: string[]; rows: string[][]; note?: string };
  know: { title: string; items: Pair[] }; asks: Pair[]; /** Where the facts come from. */ from: Pair[];
  /** The one line about WePosted, at the foot of the page. */ end: string;
};
const n = (x: number) => x.toLocaleString("en-US");
const limit = (id: string) => n(PLATFORMS.find((p) => p.id === id)!.maxText);

export const TOOLS: Tool[] = [
  {
    id: "utm-builder", name: "UTM builder", line: "A tracked link for every channel", icon: ["link", "orange"],
    title: "UTM builder: one tracked link per channel | WePosted", about: "Free UTM builder. Add source, medium and campaign to a link, and get a ready one for LinkedIn, X, Reddit and the rest at once. No sign-up.",
    h1: "UTM builder", intro: "Add campaign tags to a link, so Google Analytics can tell you which post brought each visitor. You get one link per channel in one go.",
    table: { title: "What each tag is for", head: ["Tag", "What it says", "Example"], rows: [["utm_source", "Where the link is", "linkedin"], ["utm_medium", "What kind of place that is", "social"], ["utm_campaign", "Why you shared it", "spring_launch"], ["utm_content", "Which link or version it was", "first_comment"], ["utm_term", "The keyword, for search ads", "project_planner"], ["utm_id", "The campaign’s own number", "2027_01"]], note: "Google says to always use the first three. The others are up to you." },
    know: { title: "Good to know", items: [["Write names one way", "Analytics reads linkedin and LinkedIn as two sources. That’s why this tool writes everything in small letters unless you turn it off."], ["Use social for posts", "With the medium “social”, Analytics puts visits under Organic Social. With “email” they go under Email."], ["Leave your own links alone", "Don’t add tags to links between pages of your own site. They can hide where the visitor really came from."], ["People can see the tags", "They are part of the address. Don’t put a name, an email address or a secret in them."]] },
    asks: [["Does a UTM link change the page?", "No. The page opens as usual. The tags are only read by your analytics tool."], ["Where do I see the results?", "In Google Analytics 4, open Reports, then Acquisition and Traffic acquisition. Pick session source / medium or session campaign as the first column."], ["Do UTM tags hurt my search ranking?", "They make a second address for the same page. Give the page a canonical link to its plain address, and search engines know which one counts."], ["Do you keep my links?", "No. They are made in your browser and never sent to us."]],
    from: [["Google: campaign links", "https://support.google.com/analytics/answer/10917952"], ["Google: default channel groups", "https://support.google.com/analytics/answer/9756891"]],
    end: "WePosted writes the posts these links go in, a different version for each channel. You approve what goes out.",
  },
  {
    id: "linkedin-text-formatter", name: "LinkedIn text formatter", line: "Bold, italic and lists", channel: "linkedin",
    title: "LinkedIn text formatter: bold, italic, lists | WePosted", about: "Free LinkedIn text formatter. Make words bold, italic or struck through, add bullets, and copy the result into your post. No sign-up.",
    h1: "LinkedIn text formatter", intro: "LinkedIn’s post box has no bold or italic button. Format your text here, then copy it into your post.",
    know: { title: "Use it with care", items: [["These aren’t real bold letters", "They are other characters that look bold, taken from a set made for mathematics. That’s why they survive copying."], ["Screen readers struggle with them", "Some read each letter out as a symbol, others skip it. Keep the words that matter in ordinary letters."], ["Search may miss them", "Someone who searches for a word may not find the post where you wrote it in bold characters. Leave names and keywords plain."], ["Only A to Z and digits have them", "Letters with accents are built from two characters. Other alphabets stay as they are."]] },
    asks: [["How do I make text bold on LinkedIn?", "Type or paste it here, select the words, press Bold and then Copy. Paste it into your LinkedIn post."], ["Does it work in comments and in my headline?", "Yes. They are ordinary characters, so they go anywhere LinkedIn takes text."], ["How do I get the plain text back?", "Select it and press Plain. That also works for text someone else formatted."], ["Do you read what I type?", "No. Everything happens in your browser."]],
    from: [["Unicode: mathematical letters and digits", "https://www.unicode.org/charts/PDF/U1D400.pdf"]],
    end: "WePosted’s LinkedIn agent writes posts in your own voice from your strategy. You approve each one.",
  },
  {
    id: "engagement-rate-calculator", name: "Engagement rate calculator", line: "By followers and by views", icon: ["chart", "pink"],
    title: "Engagement rate calculator, with the formula | WePosted", about: "Free engagement rate calculator for LinkedIn, X, Facebook and others. Work it out by followers or by views, see the formula, and compare posts fairly.",
    h1: "Engagement rate calculator", intro: "Type the numbers from your post. You see how many people did something with it, out of a hundred followers and out of a hundred views.",
    table: { title: "The two formulas", head: ["Rate", "How it’s worked out", "Good for"], rows: [["By followers", "Engagements ÷ posts ÷ followers × 100", "Comparing accounts, because followers are public"], ["By views", "Engagements ÷ views × 100", "Comparing your own posts, because it leaves out people who never saw them"]], note: "Engagements are reactions, comments, shares and saves added up. Some networks count clicks too, so their number can be higher." },
    know: { title: "How to read it", items: [["Compare with yourself first", "Your own last ten posts tell you more than an average from other people’s accounts."], ["Don’t mix the two rates", "The one by views is nearly always higher. Pick one and stay with it."], ["Small numbers jump around", "With 200 views, two more comments add a whole percentage point. Wait for more posts before you change course."], ["A comment isn’t a like", "The rate counts them the same. Read the comments as well: one good question can be worth more than fifty likes."]] },
    asks: [["How do you calculate engagement rate?", "Add up reactions, comments, shares and saves. Divide by followers or by views, then multiply by 100. For several posts by followers, divide by the number of posts too."], ["What is a good engagement rate?", "It depends on the network, the size of the account and which formula was used, so one number for everybody would mislead you. Higher than your own average is good."], ["Are views and impressions the same?", "Nearly. Impressions count how often a post was on a screen. Reach counts people, so someone who saw it twice counts once. Use the same one each time."], ["Do you keep my numbers?", "No. The sum is done in your browser."]],
    from: [],
    end: "WePosted compares each post with your own average and uses what worked for the next ones.",
  },
  {
    id: "character-counter", name: "Character counter", line: "X, LinkedIn, Bluesky and more", channel: "x",
    title: "X (Twitter) character counter for 8 channels | WePosted", about: `Free X (Twitter) character counter that counts links and emoji the way X does. Also checks LinkedIn, Bluesky, Mastodon and more, and splits threads.`,
    h1: "X (Twitter) character counter", intro: "Write or paste your post. It counts the way each network does, links and emoji included, and cuts a long text into a thread.",
    table: { title: "Character limits", head: ["Channel", "Longest post", "How it counts"], rows: PLATFORMS.map((p) => [p.name, n(p.maxText), ({ x: "Every link is 23, an emoji is 2", mastodon: "Every link is 23. Servers can set another limit", bluesky: "An emoji is 1", reddit: "For the text of a post", producthunt: "For the description or a comment", devto: "For a whole article" } as Record<string, string>)[p.id] ?? "Each character is 1"]), note: "X lets paying members write longer posts. The limit here is the one for everybody." },
    know: { title: "Good to know", items: [["Links on X are always 23", "A short link and a very long one cost the same, so there is no need for a link shortener."], ["Emoji cost two on X", "Even the ones made of several parts, such as families and flags."], ["Chinese, Japanese and Korean", "Most of these characters count as two on X, so a post holds about 140 of them."], ["Shorter than the limit is fine", "The limit says what fits. Stop when the point is made."]] },
    asks: [["How many characters can a tweet have?", `${limit("x")} for everybody. Members who pay X can write longer posts.`], ["Do spaces count?", "Yes. Spaces and line breaks count as one each."], [`What is the character limit on Bluesky?`, `${limit("bluesky")} characters. An emoji counts as one there.`], ["How does the thread splitter cut?", "Between sentences where it can, then between words. It never cuts a link in two. You can have each post numbered, and the numbers are counted too."], ["Do you read what I type?", "No. It is counted in your browser."]],
    from: [["X: how characters are counted", "https://docs.x.com/resources/fundamentals/counting-characters"]],
    end: "WePosted turns one idea into a version that fits each channel. You approve them before they go out.",
  },
  {
    id: "open-graph-checker", name: "Open Graph checker", line: "Your link when shared", icon: ["image", "violet"],
    title: "Open Graph checker and link preview | WePosted", about: "Free Open Graph checker. See how a link looks on LinkedIn, X, Facebook and in Google, find missing tags, and copy the corrected ones. No sign-up.",
    h1: "Open Graph checker", intro: "See how your page looks when someone shares it, what is missing, and the tags that fix it.",
    table: { title: "What the networks ask for", head: ["Network", "Picture", "Tags it reads"], rows: [["LinkedIn", "At least 1200 by 627 pixels, 1.91 to 1, up to 5 MB", "og:title, og:image, og:description, og:url"], ["Facebook", "1200 by 630 pixels is best, 200 by 200 the smallest, up to 8 MB", "og:title, og:image, og:description, og:url"], ["X", "The wide picture, with twitter:card set to summary_large_image", "twitter:card, then the og tags"]] },
    know: { title: "When the preview is wrong", items: [["The old picture still shows", "Networks keep a copy. Paste the address into LinkedIn’s Post Inspector or Facebook’s Sharing Debugger, and they read the page again."], ["Write the picture’s address in full", "Start og:image with https://. Many apps don’t understand a short address such as /share.png."], ["Put the tags in the page itself", "Most of these robots don’t run scripts. Tags that appear only after a script runs are missed."], ["Keep words away from the edges", "Apps round the corners and sometimes cut the sides."]] },
    asks: [["What is the best size for an Open Graph image?", "1200 by 630 pixels. It suits LinkedIn, Facebook and X."], ["What is Open Graph?", "A few lines in a page’s head that tell other apps which title, text and picture to show for its link. Facebook started it, and most networks and chats read it."], ["Why does my link have no picture?", "Usually og:image is missing, its address is short, or the picture is blocked or too small. Check the page above and the list says which."], ["Do you keep the address I check?", "No. Our server opens the page once, sends its tags to your browser and forgets them."]],
    from: [["LinkedIn: link previews", "https://www.linkedin.com/help/linkedin/answer/a521928"], ["Facebook: pictures for links", "https://developers.facebook.com/docs/sharing/webmasters/images/"]],
    end: "WePosted’s SEO agent checks these tags on your whole site, and the Coding agent can propose the fix.",
  },
  {
    id: "robots-txt-checker", name: "Robots.txt checker", line: "Who may read your site", icon: ["shield", "green"],
    title: "Robots.txt checker for Google and AI crawlers | WePosted", about: "Free robots.txt checker. See which pages Google, Bing, ChatGPT, Claude and Perplexity may read, which rule decides, and write a new file. No sign-up.",
    h1: "Robots.txt checker", intro: "Open your file, test any page, and see for Google and ten others whether they may read it, and which rule says so.",
    know: { title: "How crawlers read it", items: [["The closest name wins", "A crawler follows the group with its own name and ignores the group for everybody. Rules you want for both have to be in both."], ["The longest path wins", "When two rules fit a page, Google follows the longer one. If they are equally long, Allow wins."], ["Blocked isn’t hidden", "Google can still list a blocked page when others link to it. To keep a page out, let Google read it and add a noindex tag."], ["It’s a request", "Well-known crawlers follow the file. It doesn’t protect anything private: use a password for that."]] },
    asks: [["What happens if I have no robots.txt?", "Then everything may be read. Google treats a missing file as no restrictions."], ["How do I block AI training but stay in AI search?", "Block GPTBot, ClaudeBot, Google-Extended and CCBot, and leave OAI-SearchBot, Claude-SearchBot and PerplexityBot alone. The button above writes that file."], ["Does blocking Google-Extended take me out of Google?", "No. It only says whether Google may use your pages for Gemini. Search and its AI answers use Googlebot."], ["Where does the file go?", "At the top of your site, such as example.com/robots.txt. Each subdomain needs its own."], ["Do you keep the address I check?", "No. Our server opens the file once, sends it to your browser and forgets it. The testing happens in your browser."]],
    from: [["Google: how it reads robots.txt", "https://developers.google.com/search/docs/crawling-indexing/robots/robots_txt"], ["OpenAI: its crawlers", "https://developers.openai.com/api/docs/bots"], ["Anthropic: its crawlers", "https://support.claude.com/en/articles/8896518-does-anthropic-crawl-data-from-the-web-and-how-can-site-owners-block-the-crawler"], ["Perplexity: its crawlers", "https://docs.perplexity.ai/guides/bots"]],
    end: "WePosted’s GEO agent checks whether AI answers name you, and writes changes for your pages when they don’t.",
  },
  {
    id: "schema-markup-generator", name: "Schema markup generator", line: "Structured data as JSON-LD", icon: ["code", "blue"],
    title: "Schema markup generator (JSON-LD) | WePosted", about: "Free schema markup generator. Fill in a form for an organization, app, article, product, breadcrumbs or questions, and copy clean JSON-LD. No sign-up.",
    h1: "Schema markup generator", intro: "Pick what your page is about and fill in what is true. You get JSON-LD to paste into the page, without empty lines or made-up values.",
    know: { title: "Before you paste it", items: [["It goes in the page’s head", "The body works too. One block for each thing is fine, and a page can have several."], ["Say only what the page says", "Google wants structured data to match what visitors can see. Ratings nobody gave can get a page a penalty."], ["It isn’t a promise", "Correct data makes a special result possible. Google still decides whether to show one."], ["Test it once it’s live", "Google’s Rich Results Test says whether a page can get a special result. The Schema Markup Validator checks everything else."]] },
    asks: [["What is schema markup?", "A few lines in a page that say in a fixed form what it is about: a company, a product, an article. Search engines read it to understand the page."], ["Does it make me rank higher?", "Not by itself. It can change how your result looks, such as a price under the link, and it helps Google connect your name and logo."], ["Is the FAQ type still worth it?", "Not for Google: it stopped showing questions as a special result in May 2026. The questions themselves still help your readers."], ["Do you keep what I type?", "No. The code is made in your browser."]],
    from: [["Google: Organization", "https://developers.google.com/search/docs/appearance/structured-data/organization"], ["Google: Article", "https://developers.google.com/search/docs/appearance/structured-data/article"], ["Google: Software app", "https://developers.google.com/search/docs/appearance/structured-data/software-app"], ["Google: Product", "https://developers.google.com/search/docs/appearance/structured-data/product-snippet"], ["Google: what changed", "https://developers.google.com/search/updates"]],
    end: "WePosted’s SEO agent reads your whole site every day and puts the two most useful fixes first.",
  },
  {
    id: "linkedin-post-preview", name: "LinkedIn post preview", line: "See it before you post", channel: "linkedin",
    title: "LinkedIn post preview: see it before you post | WePosted", about: "Free LinkedIn post preview. See your text, line breaks and picture as they look in the feed on a computer and a phone, and what shows before “more”.",
    h1: "LinkedIn post preview", intro: "See your post the way the feed shows it, on a computer and on a phone. Above all, see which lines people read before they press “more”.",
    know: { title: "What decides the click", items: [["The first lines do the work", "The feed shows only the start of a long post. Say what it is about there, not that something is coming."], ["Line breaks use up space", "An empty line counts as a line. Three short lines with gaps can hide the point."], ["The cut isn’t fixed", "LinkedIn doesn’t publish it and changes it. This preview cuts after three lines, so take it as a guide and not as a measure."], ["A phone shows fewer words", "The same three lines hold less there. Check both before you post."]] },
    asks: [["How long can a LinkedIn post be?", `${limit("linkedin")} characters, with spaces and line breaks.`], ["How much shows before “see more”?", "About the first three lines. LinkedIn doesn’t say exactly, and a picture or a narrow screen changes it."], ["Is this connected to my LinkedIn account?", "No. Nothing is posted. Your text and your picture stay in your browser."], ["Can I make words bold?", "Not with a button on LinkedIn. Our LinkedIn text formatter does it with special characters."]],
    from: [],
    end: "WePosted’s LinkedIn agent puts the point in the first two lines, in your own voice. You approve each post.",
  },
  {
    id: "llms-txt-generator", name: "llms.txt generator", line: "And a check of the one you have", icon: ["file", "violet"],
    title: "llms.txt generator and validator | WePosted", about: "Free llms.txt generator. Start from your website’s address, edit the summary and pages, and copy the file. Or check the llms.txt you already have.",
    h1: "llms.txt generator", intro: "Type your website’s address and get a first llms.txt from its own pages. Change what you like, then copy it. You can also check the one you have.",
    know: { title: "What it can and can’t do", items: [["A short guide to your site", "It’s a plain text file that says what the site is and where the important pages are, for AI tools that open it."], ["Google doesn’t use it", "Google says such files neither help nor harm you in Search, and that you can ignore them for it."], ["It takes minutes, so keep it small", "Ten good links with a few words each are more use than a copy of your sitemap."], ["Your pages matter more", "AI answers come from pages they can read. Check your robots.txt and your text first."]] },
    asks: [["Where does llms.txt go?", "At the top of your site, such as example.com/llms.txt, as plain text."], ["What has to be in it?", "Only a heading with the name of the site. A summary and lists of links are what make it useful."], ["Is it the same as robots.txt?", "No. robots.txt says who may read what. llms.txt says what is worth reading."], ["Do you keep the address I type?", "No. Our server opens your home page once, sends what it found to your browser and forgets it."]],
    from: [["The llms.txt format", "https://llmstxt.org/"], ["Google: AI features and your website", "https://developers.google.com/search/docs/appearance/ai-features"]],
    end: "WePosted’s GEO agent asks AI the questions your buyers ask, and shows who gets named.",
  },
];

export const toolPath = (t: { id: string }) => `/tools/${t.id}` as const;
export const tool = (id: string) => TOOLS.find((t) => t.id === id);
/** For src/core/site.ts. */
const CHANGED = "2027-01-02";
export const TOOL_PAGES = Object.fromEntries(TOOLS.map((t) => [toolPath(t), { name: t.name, title: t.title, description: t.about, changed: CHANGED }]));
