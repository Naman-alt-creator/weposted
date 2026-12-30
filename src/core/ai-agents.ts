// The AI agents people can use WePosted from: how each one connects, in the words of its own guide, and what to know first.
// Used by /mcp, by a page for each agent, by the menu, and by the screen where someone lets an agent in.
import { SITE } from "./site-address";

/** The day we last read every guide in `from`. */
export const AGENTS_CHECKED = "2026-12-26";
/** The day these pages last changed, for the sitemap. */
const AGENTS_CHANGED = "2026-12-30";
export const MCP_ADDRESS = `${SITE}/api/mcp`;
export const AGENT_GROUPS = { chat: "Chat apps", code: "Coding tools and your own computer" } as const;

export type Step = { do: string; code?: string };
export type Agent = {
  id: string; name: string; group: keyof typeof AGENT_GROUPS; logo: string;
  /** Where it runs, for lists. */ where: string;
  /** One line for its page and for search engines. */ about: string; intro: string;
  steps: Step[]; ask: string; know: [string, string][];
  /** Instead of the browser sign-in, or when there is no browser. */ withKey?: Step;
  open?: [string, string]; from: [string, string][];
  /** Where it sends people back to after they let it in. */ hosts?: string[];
};

const url = MCP_ADDRESS;
const allow = "WePosted opens in your browser. Pick the brand and what it may do, then press Allow.";

export const AGENTS: Agent[] = [
  { id: "chatgpt", name: "ChatGPT", group: "chat", logo: "openai.svg", where: "Web", open: ["Open ChatGPT", "https://chatgpt.com/plugins"], hosts: ["chatgpt.com"],
    about: "Add WePosted to ChatGPT as your own plugin, sign in once, then plan and write social posts from the chat.",
    intro: "Think a post through in ChatGPT and have it land in WePosted as a draft for each channel, ready for you to approve.",
    steps: [{ do: "In ChatGPT on the web, open Plugins, press the plus button and choose Add custom MCP server." }, { do: "Name it WePosted and paste this as the Server URL. Leave the sign-in on OAuth.", code: url }, { do: "Read ChatGPT’s warning about servers it hasn’t reviewed, continue, and press Create as a plugin. Then install it." }, { do: allow }],
    ask: "Turn what we just talked about into a LinkedIn post and an X thread.",
    know: [["Set it up on the web", "OpenAI’s guide covers adding your own server in ChatGPT’s web version."], ["At work, ask your admin", "A workspace can stop people from adding their own servers. An admin can create the plugin for everyone."]],
    from: [["OpenAI’s developer mode guide", "https://developers.openai.com/api/docs/guides/developer-mode"], ["its sign-in guide", "https://developers.openai.com/plugins/build/auth"]] },

  { id: "openai-dots", name: "OpenAI dots", group: "chat", logo: "openai.svg", where: "Agents in ChatGPT", open: ["Open ChatGPT", "https://chatgpt.com/plugins"],
    about: "Dots use the plugins in your ChatGPT account, so WePosted goes there first. What works, and what isn’t certain yet.",
    intro: "A dot works on its own with the plugins in your ChatGPT account. So WePosted is added to ChatGPT first, and the dot uses it from there.",
    steps: [{ do: "Add WePosted to ChatGPT as a plugin, with this address.", code: url }, { do: allow }, { do: "Switch ChatGPT to Work, type @ and pick WePosted, so you know the plugin answers." }, { do: "Give the dot its job and mention WePosted by name." }],
    ask: "Every Monday, read what we shipped last week and draft three posts in WePosted.",
    know: [["It may not reach your dot yet", "We found no confirmation from OpenAI that a dot can use a plugin you added yourself. If yours can’t, use WePosted in a normal Work chat."], ["Leave publishing off", "A dot works while you’re away. Without the publishing permission, the most it can do is leave drafts."]],
    from: [["Apidog’s guide to dots", "https://apidog.com/blog/what-are-chatgpt-dots/"], ["OpenAI’s developer mode guide", "https://developers.openai.com/api/docs/guides/developer-mode"]] },

  { id: "claude", name: "Claude", group: "chat", logo: "claude.svg", where: "Web and desktop", open: ["Open Claude", "https://claude.ai/customize/connectors"], hosts: ["claude.ai", "claude.com"],
    about: "Add WePosted to Claude as a custom connector, sign in once, then plan, write and check your social posts in the chat.",
    intro: "Ask Claude for a post and it uses your WePosted strategy and voice, makes a version for each channel and saves them as drafts.",
    steps: [{ do: "In Claude, open Connectors, press Add and choose Add custom connector." }, { do: "Paste this address and press Continue.", code: url }, { do: "Claude finds the sign-in by itself. Check that it says OAuth, press Add, then Connect." }, { do: allow }],
    ask: "What should I post this week? Use my WePosted strategy.",
    know: [["It works on Claude’s free plan", "Free accounts can have one custom connector. Paid ones can have more."], ["On Team and Enterprise", "An owner adds it once under Organization settings, Connectors. After that everyone signs in as themselves."]],
    withKey: { do: "Choose API key as the sign-in method, send it as Authorization: Bearer, and paste a key from WePosted." },
    from: [["Claude’s guide to connectors", "https://support.claude.com/en/articles/11175166-use-connectors-in-claude"], ["its guide to custom ones", "https://claude.com/docs/connectors/custom/add-unlisted"]] },

  { id: "claude-cowork", name: "Claude Cowork", group: "chat", logo: "claude.svg", where: "Agent in Claude", open: ["Open Claude", "https://claude.ai/customize/connectors"],
    about: "Cowork uses the connectors in your Claude account. Add WePosted once and let it turn your files into drafted posts.",
    intro: "Cowork works through files and longer jobs. With WePosted connected, a folder of notes or a release document can end as a week of drafts.",
    steps: [{ do: "Add WePosted to your Claude account as a custom connector. Cowork uses the same ones.", code: url }, { do: allow }, { do: "Open Cowork, give it the files, and say you want the result in WePosted." }],
    ask: "Read the release notes in this folder and draft one post for each thing a customer would notice.",
    know: [["Already use it in Claude?", "Then there’s nothing to add. Cowork has the same connectors."], ["It reads your files, WePosted doesn’t", "Only the text Cowork puts in a draft reaches WePosted."]],
    from: [["Claude’s guide to connectors", "https://support.claude.com/en/articles/11175166-use-connectors-in-claude"]] },

  { id: "claude-duet", name: "Claude Duet", group: "chat", logo: "claude.svg", where: "Agent in Claude", open: ["Open Claude", "https://claude.ai/customize/connectors"],
    about: "Duet uses the connectors in your Claude account. How to add WePosted, and what Anthropic hasn’t documented yet.",
    intro: "Duet is an early version of Claude working beside you. It uses the connectors in your Claude account, so that’s where WePosted goes.",
    steps: [{ do: "Add WePosted to your Claude account as a custom connector.", code: url }, { do: allow }, { do: "Try it in a normal Claude chat first, then ask Duet for the same thing." }],
    ask: "Show me my WePosted drafts and tell me which one is weakest.",
    know: [["It needs a paid Claude plan", "Duet isn’t part of the free one."], ["Not promised by Anthropic yet", "Its guides don’t say whether Duet uses connectors you add yourself. If yours doesn’t, Claude and Cowork do."]],
    from: [["Tokenrip’s notes on Duet", "https://tokenrip.com/blog/claude-duet-connectors"], ["Claude’s guide to connectors", "https://support.claude.com/en/articles/11175166-use-connectors-in-claude"]] },

  { id: "gemini", name: "Gemini", group: "chat", logo: "gemini.svg", where: "Web, then mobile", open: ["Open Gemini", "https://gemini.google.com"], hosts: ["gemini.google.com"],
    about: "Add WePosted to the Gemini app as a custom app. Works in the US, in English, with a personal Google Account.",
    intro: "Add WePosted once in Gemini on the web, and it’s there on your phone too.",
    steps: [{ do: "At gemini.google.com, open Settings, then Connected Apps. It may be under Personal Intelligence." }, { do: "Under Custom apps, press Add a custom app, paste this address and press Next.", code: url }, { do: allow }],
    ask: "Which of my posts did better than usual last month?",
    know: [["Google limits who can add one", "You need to be 18 or over, in the US, on a personal Google Account, with History on. It’s in English only."], ["Not possible for you?", "Gemini CLI connects from a terminal and doesn’t need the Gemini app."]],
    from: [["Google’s guide to custom apps", "https://support.google.com/gemini/answer/17209137"]] },

  { id: "grok", name: "Grok", group: "chat", logo: "grok.svg", where: "Web", open: ["Open Grok", "https://grok.com/connectors"], hosts: ["grok.com", "x.ai"],
    about: "Add WePosted to Grok as a custom connector, sign in, and turn a conversation into posts you approve.",
    intro: "Grok sees what people are talking about on X. WePosted turns your take on it into a post that sounds like you.",
    steps: [{ do: "At grok.com/connectors, press New Connector and choose Custom." }, { do: "Paste this address.", code: url }, { do: allow }],
    ask: "Find a discussion my customers are having today and draft a post with my view on it.",
    know: [["Every Grok account has connectors", "On Grok Business and Enterprise, an admin has to add WePosted first."], ["It drafts posts, not replies", "WePosted never answers comments or posts for you."]],
    from: [["Grok’s guide to connectors", "https://docs.grok.com/grok/connectors"]] },

  { id: "grok-bot", name: "Grok Bot", group: "chat", logo: "grok-bot.svg", where: "Desktop app",
    about: "Connect WePosted to Grok Bot as a custom connector, so a bot with a routine can keep your drafts topped up.",
    intro: "Give a bot the job of keeping your week full. It drafts in WePosted, and you decide what goes out.",
    steps: [{ do: "In the sidebar, press Connect apps, then Add a custom connector at the bottom of the page." }, { do: "Name it WePosted, set the type to Remote HTTPS, and paste this as the Server URL. Leave Client ID empty.", code: url }, { do: "Press Add plugin, then Authorize when Grok asks." }, { do: allow }],
    ask: "Each morning, check if I have fewer than three drafts, and write new ones from my strategy.",
    know: [["Finish the sign-in in one go", "If it stalls for ten minutes or so, press Reconnect."], ["Leave publishing off", "A bot runs while you sleep. Drafts can wait until morning."]],
    withKey: { do: "Under HTTP headers, add Authorization with this value, using a key from WePosted.", code: "Bearer YOUR_KEY" },
    from: [["Grok’s guide to apps", "https://docs.grok.com/grok-bot/computer-and-apps"], ["its MCP reference", "https://docs.grok.com/grok-bot/mcp"]] },

  { id: "muse", name: "Muse", group: "chat", logo: "muse.svg", where: "Meta’s AI agent", hosts: ["meta.ai", "www.meta.ai"],
    about: "Ask Meta’s Muse to build a connector to WePosted, and give it a key that can write drafts but not publish.",
    intro: "Muse builds its own connector when you ask it to. A key is the smoothest way in, and you choose what that key may do.",
    steps: [{ do: "In WePosted, open Settings, then Developer, and create a key. Leave Publish unticked." }, { do: "Ask Muse to create a custom connector to this MCP server.", code: url }, { do: "Paste the key only into the secure box Muse opens for it, never into the chat." }, { do: "Ask Muse to save the connector as a skill, so it’s there next time." }],
    ask: "Draft an Instagram caption and a Threads post about our new feature in WePosted.",
    know: [["Muse asks before it acts", "It checks with you before each call to a connector. You can change that in its settings."], ["Meta hasn’t reviewed this one", "Meta explains custom connectors but doesn’t check them. Ours is open source, so anyone can."]],
    from: [["Crosswalk’s guide to Muse connectors", "https://crosswalk.to/agents/muse/custom-connector"]] },

  { id: "perplexity", name: "Perplexity", group: "chat", logo: "perplexity.svg", where: "Web", open: ["Open Perplexity", "https://www.perplexity.ai/computer/plugins"], hosts: ["www.perplexity.ai", "enterprise.perplexity.ai"],
    about: "Add WePosted to Perplexity as a remote connector, and turn research with sources into posts you can stand behind.",
    intro: "Research a topic with sources, then turn what you learned into a post. WePosted points out any number that wasn’t in the original.",
    steps: [{ do: "Open Plugins, press Add custom, then Add MCP connector, and choose Remote." }, { do: "Name it WePosted and paste this address.", code: url }, { do: "Under Advanced, set Authentication to OAuth and leave Transport on Streamable HTTP. Tick the box and press Add as plugin." }, { do: "Press Connect on its page. " + allow }],
    ask: "Research what changed in our market this month and draft a LinkedIn post with the three facts that matter.",
    know: [["In an organization", "Admins can add it for everyone. Members can only add their own if an admin allows it."], ["Check the sources", "WePosted flags facts that aren’t in the text it was given. Whether the source is right is for you to judge."]],
    withKey: { do: "Set Authentication to API Key and paste a key from WePosted." },
    from: [["Perplexity’s guide to custom connectors", "https://www.perplexity.ai/help-center/en/articles/13915507-adding-custom-remote-connectors"]] },

  { id: "perplexity-computer", name: "Perplexity Computer", group: "chat", logo: "perplexity.svg", where: "Agent in Perplexity", open: ["Open Computer", "https://www.perplexity.ai/computer/plugins"],
    about: "Connect WePosted to Perplexity Computer from its plugins page or with one command, and hand it longer jobs.",
    intro: "Computer takes on jobs with many steps. Connect WePosted and the last step can be a set of drafts instead of a document.",
    steps: [{ do: "Already added WePosted to Perplexity? Computer uses the same plugins page. Otherwise run this in a terminal.", code: `perplexity computer connectors create "WePosted" --url ${url} --auth oauth --transport streamable-http` }, { do: allow }, { do: "Start a task and name WePosted as the place for the result." }],
    ask: "Go through our last five blog posts and draft one LinkedIn post from each, a week apart.",
    know: [["Give it an end", "Say how many drafts you want. Versions that WePosted writes count towards your plan’s AI drafts."], ["You still approve", "Leave the publishing permission off and everything it makes waits for you."]],
    from: [["Perplexity’s guide to custom connectors", "https://www.perplexity.ai/help-center/en/articles/13915507-adding-custom-remote-connectors"]] },

  { id: "manus", name: "Manus", group: "chat", logo: "manus.svg", where: "Web", open: ["Open Manus", "https://manus.im"],
    about: "Add WePosted to Manus as a custom MCP server with a key you control, then let it finish jobs as drafted posts.",
    intro: "Manus signs in with a key instead of your browser. Make one that can write drafts, and turn it off whenever you like.",
    steps: [{ do: "In WePosted, open Settings, then Developer, and create a key. Leave Publish unticked." }, { do: "In Manus, open Settings, Integrations, Custom MCP Servers, and press Add Server." }, { do: "Name it WePosted, paste this as the Server URL, and give your key as the Bearer token.", code: url }, { do: "Press Test Connection." }],
    ask: "Write a case study from this call recording, then draft posts about it in WePosted.",
    know: [["Turn the key off any time", "In WePosted, under Settings, Developer. It stops working right away."], ["One key for each agent", "Then you can see when each was last used, and end one without touching the rest."]],
    from: [["Manus’s guide to custom servers", "https://manus.im/docs/integrations/custom-mcp"]] },

  { id: "rakazo", name: "Rakazo", group: "chat", logo: "rakazo.webp", where: "Open source bots", open: ["Open Rakazo", "https://rakazo.com"],
    about: "Connect WePosted to Rakazo, the open source bot app, with a browser sign-in. Both can run on your own server.",
    intro: "Rakazo is open source, and so is WePosted. Run both on your own server and your drafts never leave it.",
    steps: [{ do: "In Rakazo’s settings, add an MCP server with this address.", code: url }, { do: "Press Connect OAuth. Rakazo registers itself." }, { do: allow }, { do: "Give a bot the job, and WePosted as one of its apps." }],
    ask: "Watch our GitHub releases and draft a post in WePosted when a new one comes out.",
    know: [["Running both yourself?", "Use your own WePosted address. If it’s on a private network, Rakazo needs MCP_ALLOW_PRIVATE_ENDPOINT=true."], ["Its AI, or ours", "The bot can write the text itself. WePosted’s AI then only makes the versions for each channel."]],
    from: [["Rakazo’s guide to connections", "https://github.com/elie222/rakazo/blob/main/docs/self-host-integrations.md"]] },

  { id: "claude-code", name: "Claude Code", group: "code", logo: "claude.svg", where: "Terminal and editors",
    about: "One command adds WePosted to Claude Code. Then turn commits, changelogs and docs into posts without leaving your project.",
    intro: "Claude Code already knows what you shipped. Let it draft the post about it while the details are fresh.",
    steps: [{ do: "Run this in your project.", code: `claude mcp add --transport http weposted ${url}` }, { do: "Start Claude Code, type /mcp, choose weposted and sign in." }, { do: allow }],
    ask: "Read the commits since the last tag and draft a post about what changed, for LinkedIn and X.",
    know: [["For every project", "Add --scope user to the command."], ["Not just the terminal", "Claude Code in your editor uses the same servers."]],
    withKey: { do: "On a server without a browser, put a key in WEPOSTED_API_KEY and run this instead.", code: `claude mcp add --transport http weposted ${url} --header 'Authorization: Bearer \${WEPOSTED_API_KEY}'` },
    from: [["Claude Code’s MCP guide", "https://code.claude.com/docs/en/mcp"]] },

  { id: "codex", name: "Codex", group: "code", logo: "codex.svg", where: "Terminal and app",
    about: "Two commands connect WePosted to OpenAI’s Codex. Then draft posts about your work from the repository you’re in.",
    intro: "You just merged something worth talking about. Ask Codex to write it up, and find the drafts in WePosted.",
    steps: [{ do: "Add WePosted.", code: `codex mcp add weposted --url ${url}` }, { do: "Sign in.", code: "codex mcp login weposted" }, { do: allow }],
    ask: "Explain the bug we just fixed as a short story for LinkedIn. Don’t name the customer.",
    know: [["No browser on that machine?", "Add --no-browser to the second command, open the link it prints somewhere else, and paste the address back."], ["See if it’s connected", "Run codex mcp list, or type /mcp inside Codex."]],
    withKey: { do: "Put a key in WEPOSTED_API_KEY and add this to ~/.codex/config.toml.", code: `[mcp_servers.weposted]\nurl = "${url}"\nbearer_token_env_var = "WEPOSTED_API_KEY"` },
    from: [["OpenAI’s guide to MCP in Codex", "https://learn.chatgpt.com/docs/extend/mcp"]] },

  { id: "grok-build", name: "Grok Build", group: "code", logo: "grok.svg", where: "Terminal",
    about: "Add WePosted to Grok Build with one command and sign in on first use. Draft launch posts from your own code.",
    intro: "Build it, then say so. Grok Build can read your changes and leave the announcement in WePosted as a draft.",
    steps: [{ do: "Run this in your project.", code: `grok mcp add --transport http weposted ${url}` }, { do: "In Grok Build, type /mcps, choose weposted and press i to sign in." }, { do: allow }],
    ask: "Write a launch post for the feature on this branch, and a shorter one for X.",
    know: [["Share it with your team", "Add --scope project and it’s saved in the repository’s .grok/config.toml. Everyone still signs in as themselves."], ["Something off?", "grok mcp doctor weposted says what."]],
    withKey: { do: "Put a key in WEPOSTED_API_KEY and run this instead.", code: `grok mcp add --transport http weposted ${url} --header "Authorization: Bearer \${WEPOSTED_API_KEY}"` },
    from: [["Grok Build’s MCP guide", "https://docs.grok.com/build/features/mcp-servers"]] },

  { id: "gemini-cli", name: "Gemini CLI", group: "code", logo: "gemini-cli.svg", where: "Terminal",
    about: "Add WePosted to Gemini CLI with one command, sign in with /mcp auth, and draft posts from your terminal.",
    intro: "Google’s open source command line agent, with your drafts one question away.",
    steps: [{ do: "Add WePosted.", code: `gemini mcp add --transport http weposted ${url}` }, { do: "Start Gemini CLI and sign in.", code: "/mcp auth weposted" }, { do: allow }],
    ask: "Summarise this README as a post for people who have never heard of us.",
    know: [["Editing settings.json yourself?", "Use httpUrl for the address, not url. Gemini CLI reads url as an older kind of connection."], ["Your sign-in stays on your computer", "Gemini CLI keeps it in ~/.gemini/mcp-oauth-tokens.json."]],
    withKey: { do: "Put a key in WEPOSTED_API_KEY and run this instead.", code: `gemini mcp add --transport http --header "Authorization: Bearer $WEPOSTED_API_KEY" weposted ${url}` },
    from: [["Gemini CLI’s MCP guide", "https://github.com/google-gemini/gemini-cli/blob/main/docs/tools/mcp-server.md"]] },

  { id: "openclaw", name: "OpenClaw", group: "code", logo: "openclaw.svg", where: "Your own computer or server",
    about: "Connect WePosted to OpenClaw with a browser sign-in or a key, and message your agent when you have an idea for a post.",
    intro: "Text your agent an idea from the train. By the time you sit down, it’s a draft for each of your channels.",
    steps: [{ do: "Add WePosted.", code: `openclaw mcp set weposted '{"url":"${url}","transport":"streamable-http","auth":"oauth"}'` }, { do: "Sign in.", code: "openclaw mcp login weposted" }, { do: allow }, { do: "Check the connection.", code: "openclaw mcp status --verbose" }],
    ask: "Save this as an idea and draft it for LinkedIn: customers keep asking for fewer features.",
    know: [["OpenClaw on another machine?", "If the browser can’t reach it, copy the address it failed on into openclaw mcp login weposted --callback-url."], ["Leave publishing off", "Your agent also reads messages from other people. Drafts are a safe limit."]],
    withKey: { do: "Put a key in WEPOSTED_API_KEY where OpenClaw’s Gateway runs, and use this instead.", code: `openclaw mcp set weposted '{"url":"${url}","transport":"streamable-http","headers":{"Authorization":"Bearer \${WEPOSTED_API_KEY}"}}'` },
    from: [["OpenClaw’s MCP guide", "https://docs.openclaw.ai/cli/mcp"]] },

  { id: "hermes", name: "Hermes", group: "code", logo: "hermes.svg", where: "Your own computer or server",
    about: "Connect WePosted to Hermes Agent with two commands, so the agent that remembers your work can draft posts about it.",
    intro: "Hermes remembers what you’ve worked on together. That’s most of what a good post needs.",
    steps: [{ do: "Add WePosted.", code: `hermes mcp add weposted --url ${url} --auth oauth` }, { do: "Sign in.", code: "hermes mcp login weposted" }, { do: allow }],
    ask: "Look back at what we did this month and suggest five posts from it.",
    know: [["Already have a session open?", "Type /reload-mcp and Hermes picks up the new server."], ["Memory stays with Hermes", "WePosted gets the text of a draft and nothing else Hermes knows."]],
    withKey: { do: "Put a key in ~/.hermes/.env as WEPOSTED_API_KEY and add this to ~/.hermes/config.yaml.", code: `mcp_servers:\n  weposted:\n    url: "${url}"\n    headers:\n      Authorization: "Bearer \${WEPOSTED_API_KEY}"` },
    from: [["Hermes Agent’s MCP guide", "https://hermesagent.com/docs/user-guide/features/mcp"]] },

  { id: "kimi-code", name: "Kimi Code", group: "code", logo: "kimi.svg", where: "Terminal",
    about: "Add WePosted to Kimi Code’s mcp.json, sign in with one command, and turn finished work into drafted posts.",
    intro: "Finish the task, then ask Kimi Code to tell people about it. The drafts are waiting in WePosted when you’re ready.",
    steps: [{ do: "Add this to ~/.kimi-code/mcp.json.", code: `{\n  "mcpServers": {\n    "weposted": { "url": "${url}" }\n  }\n}` }, { do: "In Kimi Code, sign in.", code: "/mcp-config login weposted" }, { do: allow }],
    ask: "Write a post about the hardest part of this change, for other developers on Bluesky and Mastodon.",
    know: [["Just for one project", "Put the file at .kimi-code/mcp.json in that repository instead."], ["See if it’s connected", "Type /mcp inside Kimi Code."]],
    withKey: { do: "Put a key in WEPOSTED_API_KEY and name it in the file. Then you don’t need to sign in.", code: `"weposted": { "url": "${url}", "bearerTokenEnvVar": "WEPOSTED_API_KEY" }` },
    from: [["Kimi Code’s MCP guide", "https://www.kimi.com/code/docs/en/kimi-code-cli/customization/mcp.html"]] },

  { id: "deepseek-harness", name: "DeepSeek Harness", group: "code", logo: "deepseek.svg", where: "Terminal and web",
    about: "Add WePosted to DeepSeek’s open source harness as an MCP client plugin, with a key kept out of the file.",
    intro: "DeepSeek’s harness is made of plugins, and one of them speaks MCP. Point it at WePosted and it gets the same tools as any other agent.",
    steps: [{ do: "In WePosted, open Settings, then Developer, and create a key. Leave Publish unticked. Put it in WEPOSTED_API_KEY." }, { do: "Add this plugin to your harness configuration.", code: `- id: mcp-weposted\n  name: '@deepseek-ai/dsh-mcp-client'\n  config:\n    serverName: weposted\n    transport: streamable-http\n    url: ${url}\n    headers:\n      Authorization: !!js '\`Bearer \${process.env.WEPOSTED_API_KEY}\`'` }, { do: "Restart the harness and ask it to list its WePosted tools." }],
    ask: "List my WePosted channels, then draft the same news for the two with the shortest limits.",
    know: [["A browser sign-in is possible", "The plugin supports it when you also load a credentials provider. A key is less to set up."], ["Use the exact address", "It doesn’t follow redirects, so copy the address as it’s written here."]],
    from: [["The plugin’s own guide", "https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/mcp/mcp-client/README.md"]] },

  { id: "paperclip", name: "Paperclip", group: "code", logo: "paperclip.svg", where: "Teams of agents",
    about: "Connect WePosted to Paperclip once, and every agent on your team there can draft posts, within the limits you set.",
    intro: "Paperclip runs a company of agents. Connect WePosted and the one in charge of marketing has somewhere to put its work.",
    steps: [{ do: "In the sidebar, open Plugins, press Add and choose MCP server URL." }, { do: "Paste this address and press Continue, then Check link.", code: url }, { do: "Paperclip finds the browser sign-in and registers itself." }, { do: allow }],
    ask: "Have marketing draft next week’s posts in WePosted and tell me when they’re ready to read.",
    know: [["Two sets of limits", "Paperclip can allow, ask about or turn off each action. WePosted checks your permissions as well."], ["Only the agents Paperclip runs", "Claude Code or Codex outside Paperclip need their own connection."]],
    withKey: { do: "Press Change next to the sign-in, choose Key or token, and paste a key from WePosted." },
    from: [["Paperclip’s guide to custom servers", "https://docs.paperclip.ing/connectors/custom-mcp-servers/"]] },
];

export const agent = (id: string) => AGENTS.find((a) => a.id === id);
export const agentPath = (a: Agent) => `/mcp/${a.id}` as const;
/** The agent behind an address, for the screen that asks whether to let it in. Only for addresses it really owns, never by the name it gives itself. */
export const agentAt = (host: string) => AGENTS.find((a) => a.hosts?.includes(host));
/** For src/core/site.ts: what search engines are told about each agent's page. */
export const AGENT_PAGES = Object.fromEntries(AGENTS.map((a) => [agentPath(a), { name: a.name, title: `Use WePosted in ${a.name}`, description: a.about, changed: AGENTS_CHANGED }]));
