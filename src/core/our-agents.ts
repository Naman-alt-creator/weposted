// The public page of each agent people look for by name. Every other channel has an agent too, on /platforms.
import type { Plan } from "./plans";

type Pair = [string, string];
export type OurAgent = {
  id: string; name: string; /** What it is for, in a few words. */ line: string; /** A channel's icon, or one of ours. */ channel?: string; icon?: "globe" | "chat" | "pen";
  title: string; about: string; h1: string; intro: string; open: string;
  steps: Pair[]; does: Pair[]; keeps: Pair[]; asks: Pair[];
  /** What each plan has of it. */ plan: [label: string, of: (p: Plan) => string];
  end: { title: string; text: string };
};
const n = (x: number, one: string, many = `${one}s`) => `${x} ${x === 1 ? one : many}`;

export const OUR_AGENTS: OurAgent[] = [
  {
    id: "reddit", name: "Reddit agent", line: "Threads worth answering", channel: "reddit", open: "/agents/reddit",
    title: "Reddit agent: find threads and draft replies | WePosted", about: "It finds Reddit threads where you can really help, reads the community’s rules, and drafts an honest reply. You post it from your own account.",
    h1: "A Reddit agent that helps before it mentions you", intro: "It finds people asking for what you do, and drafts an answer that is useful even if they never try it. You post it yourself.",
    steps: [["It works out what to look for", "From your website: the problem in your customers’ words, the kind of product, and what people use instead. You can change the phrases."], ["It finds threads", "It searches Reddit and keeps the threads where someone asks for help you can give. Each one says what they want and why you fit."], ["It drafts the reply, you post it", "It reads the thread and the community’s rules first. You change what you like, copy it, and post it from your own account."]],
    does: [["Answers first", "The reply helps with the question. Your product comes up only if it does what they asked for."], ["Says who you are", "When it mentions you, it says plainly that it’s your own product. It never plays a happy customer."], ["Reads the rules", "It shows what the community says about promotion. If it can’t open the rules, it tells you to look first."], ["Keeps a list", "Threads to answer, and the ones you did. A thread you hide doesn’t come back."], ["Looks again by itself", "Every week, or three times a week on Pro and Agency. It tells you when there’s something new."], ["Writes your own posts too", "The Reddit agent writes a version of your posts for Reddit, with a plain title and your link near the end."]],
    keeps: [["It never posts, votes or sends messages", "Reddit can ban accounts that do this by machine. Yours stays in your hands."], ["No promise about bans", "Honest, useful replies are the safest way to take part, but moderators decide. Read the rules and don’t reply everywhere."], ["It doesn’t see all of Reddit", "It finds threads through web search. It misses some, and the newest can take a while to show up."]],
    asks: [["Does it post to Reddit for me?", "No. It drafts, and you post from your own account. That keeps you in control and your account safe."], ["Do I need to connect my Reddit account?", "No. Finding threads and drafting replies works without it."], ["Can I add a thread I found myself?", "Yes. Paste its link and ask for a reply."]],
    plan: ["Reddit replies a month", (p) => String(p.extras.reply)],
    end: { title: "See which threads it finds", text: "Add your website and it works out what to look for." },
  },
  {
    id: "x", name: "X agent", line: "Posts and threads you approve", channel: "x", open: "/agents/x",
    title: "X agent: posts and threads you approve | WePosted", about: "It writes X posts and threads from your strategy, fits them to 280 characters, picks a time and publishes the ones you approve. From $39 a month.",
    h1: "An X agent that writes, and waits for your yes", intro: "It turns one idea into a post or a thread that belongs on X, fits the limit and sounds like you.",
    steps: [["It learns what you’re about", "From your website and the strategy you approve."], ["It writes for X", "A single post when one thing is worth saying, a thread when there are several. You can have one ready for every day of the week."], ["You approve, it publishes", "At the times you agreed to. Nothing goes out before that."]],
    does: [["Threads that hold together", "The first post stands on its own, and every one after it adds something."], ["Counts the way X does", "280 characters, and every link counts as 23. It checks before you see it."], ["Rewrites on request", "Shorter, sharper, another tone, or an instruction in your own words."], ["Learns from your edits", "On Pro and Agency it notices what you keep changing and does it from then on."], ["Pictures", "Add your own, or have a simple one drawn."], ["Your numbers", "How each post did next to your own average, and the times that worked."]],
    keeps: [["It doesn’t reply, follow or send messages", "Conversations are yours."], ["X charges for posts from apps", "That’s why the plans include a set number. Connect your own X app and our limit goes away."], ["No promise of followers", "It helps you post well and regularly. Whether people follow is up to them."]],
    asks: [["Can it post without asking me?", "No. You approve a post, or a whole week, first."], ["Does it write threads?", "Yes, when the idea has enough in it. You can also ask for one."], ["Why do posts with a link have their own limit?", "X charges apps much more for a post with a link than for one without."]],
    plan: ["X posts a month", (p) => (p.ownAppOnly ? "No limit, through your own X app" : `${p.paidPosts}, ${p.paidLinks} with a link`)],
    end: { title: "Read your first X post", text: "Add your website and see what it would say." },
  },
  {
    id: "linkedin", name: "LinkedIn agent", line: "Posts in your own voice", channel: "linkedin", open: "/agents/linkedin",
    title: "LinkedIn agent: posts in your own voice | WePosted", about: "It writes LinkedIn posts from your strategy, in your voice, and publishes the ones you approve. It learns from what you change and from your results.",
    h1: "A LinkedIn agent that sounds like you", intro: "One idea per post, the point in the first two lines, and nothing you didn’t say. You approve each one.",
    steps: [["It reads your website", "Then drafts who you’re for and what to be known for. You change it and approve it."], ["It writes the week", "Posts from your strategy, your release notes or a rough thought, up to one a day."], ["You read, it publishes", "Approve one post or the whole week. It goes out at the times you agreed to."]],
    does: [["Checks what it wrote", "Numbers, names and claims that aren’t in your material are pointed out before you approve."], ["Your voice", "Give it posts you like and words you never use. Tell this agent things the others don’t need to know."], ["Document posts", "It writes the words for each slide of a carousel, and you add the PDF."], ["Rewrites on request", "Another opening, shorter, or a different tone."], ["One calendar", "LinkedIn next to every other channel, and the same idea written differently for each."], ["Results", "Where LinkedIn shares the numbers, you see each post next to your own average."]],
    keeps: [["It doesn’t comment or connect for you", "No automatic likes, comments or connection requests."], ["LinkedIn’s long articles", "LinkedIn doesn’t let apps publish those. The Writer agent writes articles for your own site instead, and this one writes the post about it."], ["What LinkedIn doesn’t share", "Some numbers for personal profiles need LinkedIn’s permission, and then we leave them out instead of guessing."]],
    asks: [["Will people notice that AI wrote it?", "It starts from what you do and how you write, and you change what isn’t right. Posts nobody checks are the ones people notice."], ["Can it post to a company page?", "It can, once LinkedIn has approved the app for pages."], ["How often should I post?", "Start with a number you can keep up. You choose one to seven a week."]],
    plan: ["AI drafts a month, for all channels", (p) => String(p.drafts)],
    end: { title: "Read your first LinkedIn post", text: "Add your website and see how it says what you do." },
  },
  {
    id: "seo", name: "SEO agent", line: "What to fix on your site first", icon: "globe", open: "/agents/seo",
    title: "SEO agent: what to fix on your site | WePosted", about: "It reads up to 50 pages of your website every day, tells you which two things to fix first, and gives you text and code to paste. Changes nothing itself.",
    h1: "An SEO agent that tells you what to fix first", intro: "It reads your site the way a search engine does, and puts the two things that matter most at the top.",
    steps: [["Add your website", "It reads up to 50 pages, your robots.txt and your sitemap."], ["Start with two fixes", "Each one says which pages, why it matters and how to fix it. Many come with a line to paste."], ["It keeps watching", "It checks again every day and tells you only when something new is wrong."]],
    does: [["Finds what hides your pages", "Pages closed to Google, dead links, wrong addresses and pages that are empty before scripts run."], ["Writes titles and descriptions", "For pages without one, or with one that is too long or used twice."], ["Notices slow pages", "It lists the ones that kept it waiting."], ["Watches competitors", "Add up to three sites. It shows which pages they added since the last check."], ["Shows your numbers from Google", "Connect Search Console and Analytics to see your clicks and average position, the searches you nearly rank for, and the pages people see but don’t open."], ["Uses no AI drafts", "Checking your site doesn’t count toward your plan."]],
    keeps: [["It changes nothing on your site", "You or your developer make the change."], ["No backlinks or search volumes", "It doesn’t know who links to you, or how many people search for something. Your average positions come from your own Search Console, once you connect it."], ["No promise of first place", "It removes what stands in the way. The rest depends on what you write and who else is there."]],
    asks: [["Do I need to install anything?", "No. It reads your public pages, like any visitor."], ["Does it work with any website?", "Yes, if its pages are public. A site that blocks unknown visitors may not let it in."], ["Can it fix things for me?", "It writes the titles, descriptions and code. You put them on your site."]],
    plan: ["Pages read, every day", () => "Up to 50"],
    end: { title: "Find your first two fixes", text: "Add your website. The check takes about a minute." },
  },
  {
    id: "geo", name: "GEO agent", line: "Whether AI names you", icon: "chat", open: "/agents/geo",
    title: "GEO agent: does AI name your company? | WePosted", about: "It asks an AI your buyers’ questions every week and shows whether you were named, who was named instead, and which pages the answer came from.",
    h1: "A GEO agent that asks AI about you", intro: "GEO is about being named when someone asks an AI. It asks what your buyers would ask, and shows you the answers.",
    steps: [["Pick the questions", "It suggests what a buyer would ask before they know you. You choose."], ["It asks, without giving you away", "An AI with live web search answers. It isn’t told who wants to know."], ["See who was named", "You, your competitors, and the pages the answer was read from. Then it asks again every week."]],
    does: [["Counts the names", "How often you come up next to everyone else the answers mention."], ["Shows how it describes you", "The exact words the answer used about you, and whether they were kind."], ["Finds where to be mentioned", "The pages behind the answers, and a short message to whoever runs one. You send it."], ["Checks who may read your site", "Which AI crawlers your robots.txt lets in, and what they see before scripts run."], ["Makes your llms.txt", "A list of your pages for AI assistants. Some read it, and none promise to."], ["Hands over to the Writer agent", "When nobody named you, one button starts an article that answers the question."]],
    keeps: [["One AI at a time", "Today it asks OpenAI’s model on the hosted version. ChatGPT, Gemini and Perplexity can answer differently."], ["Answers change", "The same question can get another answer tomorrow. Look at the weeks together."], ["Nobody can promise a mention", "It shows where you stand and what might help."]],
    asks: [["What is GEO?", "Generative engine optimisation: helping AI assistants find, understand and name you. SEO does the same for search results."], ["Is it the same answer I’d get in ChatGPT?", "Not exactly. It asks an OpenAI model with web search, but ChatGPT also uses what it knows about you and your chats."], ["Which questions should I track?", "Ones a buyer asks before they know your name, such as the best tool for their job. Leave your own name out."]],
    plan: ["Questions tracked every week", (p) => String(p.tracked)],
    end: { title: "Ask it about your market", text: "Add your website and see who gets named." },
  },
  {
    id: "writer", name: "Writer agent", line: "Articles people search for", icon: "pen", open: "/agents/writer",
    title: "Writer agent: articles for your own site | WePosted", about: "It writes articles that answer what people search for, from your own pages and notes, and updates old ones. Publish to WordPress, Ghost and more.",
    h1: "A Writer agent for articles people search for", intro: "It answers one search per article, from your own pages and notes. What it can’t back up, it points out.",
    steps: [["Pick a search", "It suggests some from your site, and from questions where an AI didn’t name you."], ["Read what it wrote", "The answer comes first, then the detail. Claims to check and things only you can add are listed beside it."], ["Publish it and share it", "Send it to a connected blog, or copy it to your site. Then your channels’ agents write the posts about it."]],
    does: [["Updates old pages", "Give it a page on your site. It keeps what still helps and rewrites the rest, at the same address."], ["Changes one part", "Make the opening shorter or one section plainer, and leave the rest alone."], ["Links to your pages", "Only to pages that exist. A link it made up is taken out."], ["Draws a picture", "A wide one for the top, without words in it."], ["Publishes to blogs", "WordPress, Ghost, Dev.to and Hashnode, after you’ve read it."], ["One a week, if you like", "It can write the next article by itself and tell you when it’s ready to read."]],
    keeps: [["No search volumes", "It doesn’t know how many people search for something. With Search Console connected, it does know which searches you nearly rank for."], ["Your site stays yours", "For other website builders you copy the text, as Markdown or HTML."], ["It won’t make up experience", "Stories, numbers and opinions have to come from you."]],
    asks: [["Will Google punish AI articles?", "Google says it rewards helpful content however it’s made, and acts against pages made in bulk to win rankings. So it writes few, from your own material, and you check each one."], ["Can I set the tone?", "Yes: your own voice, or authoritative, conversational or direct."], ["Who owns the article?", "You do."]],
    plan: ["Articles a month", (p) => n(p.extras.article, "article")],
    end: { title: "Read your first article", text: "Add your website and pick one of the searches it suggests." },
  },
];
export const ourPath = (a: { id: string }) => `/agent/${a.id}` as const;
export const ourAgent = (id: string) => OUR_AGENTS.find((a) => a.id === id);
/** For src/core/site.ts. */
const CHANGED = "2026-12-30";
export const OUR_PAGES = Object.fromEntries(OUR_AGENTS.map((a) => [ourPath(a), { name: a.name, title: a.title, description: a.about, changed: CHANGED }]));
