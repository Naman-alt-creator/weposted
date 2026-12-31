/**
 * Stands in for the AI while the demo is recorded, so every recording says the same. The words are ours, about WePosted itself.
 * Nothing here is a result: it names nobody's numbers, and the page says that the drafts are examples.
 */
import http from "node:http";

const IDEAS = [
  ["Nobody hears about the second week", "A launch gets one good day. Then the posts stop, because building starts again.\n\nPlan the week after before you launch: one thing you fixed, one question somebody asked, one thing you left out and why.\n\nWhat do you post in week two?",
    "A launch gets one good day. Plan the week after it first:\n\n– one thing you fixed\n– one question somebody asked\n– one thing you left out, and why"],
  ["Read your pricing page out loud", "Before you write a post about your price, read the page out loud.\n\nWherever you stop to explain something, a visitor stops too. That sentence is the one to fix, and it's also your next post.",
    "Read your pricing page out loud. Wherever you stop to explain, a visitor stops too. Fix that sentence first."],
  ["A changelog is a content plan", "Every line in your changelog answers a question someone had.\n\nPick one. Say who asked, what was in their way and what it does now. That's a post, and you've already done the work.",
    "Every line in your changelog answers a question someone had. Pick one and say what was in their way. That's your post."],
  ["The best question is in your inbox", "The question a customer emailed you is the one ten others typed into Google.\n\nAnswer it on your site, in their words. Then post the short version.",
    "The question a customer emailed you is one that others typed into Google. Answer it on your site, in their words."],
  ["One answer beats five networks", "You don't need to be everywhere. You need one clear answer to what your buyers ask, in the place where they ask it.\n\nStart there. Add the next channel when the first one feels easy.",
    "You don't need five networks. You need one clear answer, in the place where your buyers ask."],
];
const STRATEGY = {
  name: "WePosted", category: "Social and organic marketing software", cta: "Get started",
  about: "WePosted does social and organic marketing for one brand, starting from its website. It drafts the strategy, the posts and the articles, and checks the site for search and AI answers. Nothing goes out until a person says yes.",
  audience: "Solo founders and small software teams who build more than they post.", tone: "Plain and direct. Short sentences, no hype.", message: "Your marketing gets done while you build, and you have the last word.", perWeek: 5,
  position: "For founders who sell a product and have nobody to market it. WePosted reads the website, then writes the posts, articles and replies, and finds what search engines trip over. Unlike a tool that only sends posts out, it starts from what the business does.",
  model: "A monthly subscription for the hosted version. Running your own copy is free.",
  features: ["Reads your website and writes the strategy", "Drafts a version of each post for every channel", "Checks your site for search and AI answers", "Writes articles for your own site"],
  voice: ["Say what it does before why it matters.", "Use the words buyers use.", "Never promise a result."],
  marketing: ["Give each page its own title, because that's what search shows first.", "Post what changed in the product, twice a week.", "Answer one question buyers search for in an article."],
  customers: [
    { who: "Solo founders with a live product", now: "They post on launch day and then go back to building.", trigger: "A quiet month after a launch" },
    { who: "Software teams without a marketer", now: "Whoever has time writes something, so it changes every week.", trigger: "A blog with three old posts" },
  ],
  messages: [
    { who: "Solo founders with a live product", say: "Your marketing gets done while you build, and you approve what goes out.", proof: "Every draft waits for a yes" },
    { who: "Software teams without a marketer", say: "Posts, articles and site fixes come from one strategy.", proof: "One set of files for every agent" },
  ],
  doubts: [{ doubt: "Will it sound like me?", answer: "It writes from your own pages, and you can change every line." }, { doubt: "Can it post without me?", answer: "No. Every draft waits for your approval." }],
  channels: [
    { name: "LinkedIn", why: "Founders talk there about how they build, and buyers read along.", effort: "medium" }, { name: "Articles on your site", why: "People search for the problem before they know a product for it.", effort: "medium" },
    { name: "Reddit", why: "The same questions come up in founder communities.", effort: "low" }, { name: "AI answers", why: "Buyers ask an assistant to compare tools.", effort: "low" },
  ],
  month: [
    { focus: "Fix what people land on", steps: ["Give the pricing page its own description", "Say who it's for in the first line"] }, { focus: "Start on LinkedIn", steps: ["Post two things that changed", "Link the profile from the website"] },
    { focus: "Answer one real question", steps: ["Publish one article", "Answer the same question on Reddit"] }, { focus: "Look at what worked", steps: ["Compare the posts by replies", "Plan the next month from the best two topics"] },
  ],
  topics: [{ name: "Marketing for one", why: "They have an hour a week for it." }, { name: "Building in public", why: "Founders follow people who show the work." }],
  ideas: IDEAS.map(([title], i) => ({ topic: i % 2 ? "Building in public" : "Marketing for one", title, angle: "Something a founder can use today.", lines: ["Nothing goes out"] })),
};
const ARTICLE = {
  title: "How to market a product when you build it alone", description: "What to do first when you have an hour a week for marketing: one page, one question and one channel.", gaps: [],
  body: "Start with the page people land on, answer one question they already ask, and post in one place. That fits in an hour a week.\n\n## What should you fix first?\n\nThe first line of your home page. It should say what the product does and who it's for.\n\n## Which channel comes first?\n\nThe one where your buyers already ask questions.",
};

/** Picks the answer by what is asked for. */
const answer = (p, input) => {
  if (p.perWeek) return STRATEGY;
  if (p.companies) return { companies: [{ name: "Postiz", link: "https://postiz.com", about: "An open source tool to publish posts on many networks.", differs: "You bring the posts yourself." }, { name: "Buffer", link: "https://buffer.com", about: "A tool to plan and publish posts.", differs: "You decide what to write." }] };
  if (p.reply && p.drafts) return { reply: "Start with the first post in your feed. It has the earliest date, and it needs your yes to go out.\n\nThen look at the site audit: it lists what to fix first, with the page it's on.\n\nThe article has no date, so it can wait.", drafts: [], rules: [] };
  if (p.format) { const [title, long, short] = IDEAS.find(([t]) => input.includes(t)) ?? IDEAS[0]; const has = (f) => p.format.enum.includes(f); const x = p.format.enum.includes("thread"); return { format: has("post") ? "post" : p.format.enum[0], title: /title, required/i.test(p.title.description ?? "") ? title : "", text: x ? short : long, parts: [] }; }
  if (p.gaps) return ARTICLE;
  if (p.title && p.body) { const [title, body] = IDEAS.find(([t]) => input.includes(t)) ?? IDEAS[0]; return { title, body }; }
  if (p.topics) return { topics: [{ phrase: "how to market a product alone", title: ARTICLE.title, why: "Founders ask it before they look for a tool.", page: "" }] };
  if (p.words) return { words: ["marketing for solo founders"] };
  if (p.questions) return { questions: /website should answer/.test(input) ? ["what does weposted cost", "can weposted post without my approval", "can i run weposted myself"] : ["how do solo founders keep up with marketing", "tools that write posts for a small software company", "open source tools for social media"] };
  if (p.answers && /<questions>/.test(input)) return { answers: [] };
  if (p.answers) return { answers: [...input.matchAll(/number="(\d+)"/g)].map((m) => ({ number: +m[1], names: ["Buffer", "Hootsuite"] })) };
  return Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v.type === "array" ? [] : v.type === "integer" ? 1 : v.enum?.[0] ?? ""]));
};
http.createServer((req, res) => {
  let s = "";
  req.on("data", (d) => (s += d)).on("end", () => {
    const q = JSON.parse(s || "{}"), shape = q.text?.format?.schema?.properties;
    if (/images/.test(req.url)) { res.statusCode = 400; return void res.end(JSON.stringify({ error: { message: "No pictures in the demo" } })); }
    const text = shape ? JSON.stringify(answer(shape, String(q.input))) : "People often name Buffer and Hootsuite for this.";
    res.setHeader("content-type", "application/json");
    setTimeout(() => res.end(JSON.stringify({ id: "demo", object: "response", model: q.model, status: "completed", usage: { input_tokens: 0, output_tokens: 0 }, output: [
      ...(q.tools ? [{ type: "web_search_call", id: "ws", status: "completed", action: { type: "search", sources: [] } }] : []),
      { type: "message", id: "m", role: "assistant", status: "completed", content: [{ type: "output_text", text, annotations: [] }] }] })), 250);
  });
}).listen(4300, "127.0.0.1", () => console.log("The demo's words are ready on port 4300"));
