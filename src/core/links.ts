// The address someone gives as their website. Runs in the browser too, so it can answer while they type.

// These show a sign-in page to anyone else, or ask apps not to read them. Reading one would describe the network instead of the person.
export const WALLED: Record<string, string> = { "linkedin.com": "LinkedIn", "x.com": "X", "twitter.com": "X", "instagram.com": "Instagram", "threads.net": "Threads", "threads.com": "Threads", "facebook.com": "Facebook", "tiktok.com": "TikTok" };
export const hostOf = (link: string) => { try { return new URL(/^https?:/i.test(link) ? link : `https://${link}`).hostname.toLowerCase(); } catch { return ""; } };
export const walled = (link: string) => { const host = hostOf(link.trim()); return Object.entries(WALLED).find(([d]) => host === d || host.endsWith(`.${d}`))?.[1]; };

/** True when the whole text is one web address, with or without https. */
export const isLink = (text: string) => !/\s/.test(text) && /^(https?:\/\/\S+|[\w-]+(\.[\w-]+)*\.[a-z]{2,}([/?#]\S*)?)$/i.test(text);

// Pages on these belong to the network or the store, not to the person. The landing page keeps the same list, and a test compares them.
export const NOT_SITES: Record<string, string> = {
  ...WALLED, "github.com": "GitHub", "gitlab.com": "GitLab", "youtube.com": "YouTube", "youtu.be": "YouTube", "reddit.com": "Reddit", "medium.com": "Medium", "substack.com": "Substack", "bsky.app": "Bluesky", "mastodon.social": "Mastodon",
  "pinterest.com": "Pinterest", "t.me": "Telegram", "telegram.me": "Telegram", "discord.com": "Discord", "discord.gg": "Discord", "dev.to": "Dev.to", "producthunt.com": "Product Hunt", "dribbble.com": "Dribbble", "behance.net": "Behance", "linktr.ee": "Linktree",
  "tumblr.com": "Tumblr", "vk.com": "VK", "twitch.tv": "Twitch", "kick.com": "Kick", "skool.com": "Skool", "whop.com": "Whop", "indiehackers.com": "Indie Hackers", "wa.me": "WhatsApp", "g.page": "Google", "maps.app.goo.gl": "Google Maps", "apps.apple.com": "the App Store", "play.google.com": "Google Play",
};
const network = (host: string) => Object.entries(NOT_SITES).find(([d]) => host === d || host.endsWith(`.${d}`))?.[1];

/** The one website address in what someone typed, or why it isn't one. */
export function websiteOf(text: string): { link: string; why: "" } | { link: ""; why: string } {
  const link = text.trim();
  const no = (why: string) => ({ link: "" as const, why });
  if (!link) return no("Add the address of your website, like yourcompany.com.");
  if (!isLink(link)) return no(/\s/.test(link) && link.split(/\s+/).filter(isLink).length > 1 ? "Add one website address, not several." : "That isn't a website address. Write it like yourcompany.com.");
  const name = network(hostOf(link));
  return name ? no(`That's a page on ${name}, not a website of your own. Add your website's address, like yourcompany.com.`) : { link, why: "" };
}
