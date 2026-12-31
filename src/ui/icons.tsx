// Thin single-line icons, always in the text color.
const PATHS = {
  close: "M5 5l10 10M15 5L5 15",
  left: "M12 4l-6 6 6 6",
  right: "M8 4l6 6-6 6",
  plus: "M10 4v12M4 10h12",
  more: "M5 10h.01M10 10h.01M15 10h.01",
  down: "M6 8l4 4 4-4",
  check: "M4.5 10.5l3.5 3.5 7.5-8",
  menu: "M4 6h12M4 10h12M4 14h12",
  updown: "M7 8l3-3 3 3M7 12l3 3 3-3",
  minus: "M5 10h10",
  clip: "M14.5 9.5l-4.6 4.6a3 3 0 0 1-4.3-4.3l5.6-5.5a2 2 0 0 1 2.8 2.8l-5.5 5.5a1 1 0 0 1-1.4-1.4l4.7-4.7",
  send: "M10 16V4.5M5.5 9L10 4.5 14.5 9",
  todo: "M3.5 5.5L5 7l2.5-3M3.5 14L5 15.5l2.5-3M10.5 6H17M10.5 14H17",
  folder: "M3 6a1.5 1.5 0 0 1 1.5-1.5h3l2 2h6A1.5 1.5 0 0 1 17 8v6a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 3 14z",
  file: "M5.5 3h6l3.5 3.5V16a1 1 0 0 1-1 1h-8.5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11.5 3v3.5H15M7.5 10.5h5M7.5 13.5h3",
  library: "M4 4h5v5H4zM11 4h5v5h-5zM4 11h5v5H4zM11 11h5v5h-5z",
  calendar: "M4 5.5h12V16H4zM4 9h12M7.5 3.5v3M12.5 3.5v3",
  week: "M4 5h12M4 10h12M4 15h7",
  clock: "M10 3.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM10 6.5V10l2.5 1.5",
  bell: "M5.5 13.5V9a4.5 4.5 0 0 1 9 0v4.5l1.5 1H4zM8.5 17h3",
  chat: "M4 4.5h12v9H9L5.5 16.5v-3H4z",
  write: "M4 16h3l8.5-8.5-3-3L4 13zM11 6l3 3",
  person: "M10 4a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM4.5 16.5c.6-2.6 2.8-4 5.5-4s4.9 1.4 5.5 4",
  people: "M7.5 5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM3 15.5c.5-2.2 2.3-3.3 4.5-3.3s4 1.1 4.5 3.3M12.8 5.3a2.5 2.5 0 0 1 0 4.5M14.3 12.5c1.4.5 2.3 1.5 2.7 3",
  pause: "M7.5 5v10M12.5 5v10",
  bullets: "M8 5.5h8.5M8 10h8.5M8 14.5h8.5M4 5.5h.01M4 10h.01M4 14.5h.01",
  numbers: "M9 5.5h7.5M9 10h7.5M9 14.5h7.5M3.5 4.5l1.3-.7V8M3.3 12.6c.3-1.2 2.2-1 2.2.1 0 .9-2.2 1.6-2.2 2.7h2.4",
  external: "M8.5 5H5v10h10v-3.5M11.5 4.5h4v4M15.5 4.5l-6 6",
  link: "M8.5 11.5a3 3 0 0 0 4.3 0l2.4-2.4a3 3 0 0 0-4.3-4.3l-1 1M11.5 8.5a3 3 0 0 0-4.3 0l-2.4 2.4a3 3 0 0 0 4.3 4.3l1-1",
  table: "M3.5 4.5h13v11h-13zM3.5 8.2h13M3.5 11.8h13M8 4.5v11",
  image: "M3.5 4.5h13v11h-13zM3.5 13l3.8-3.8 3.4 3.4 2-2 3.8 3.4M12.8 7.8h.01",
  box: "M3.5 5.5a1.5 1.5 0 0 1 1.5-1.5h10a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5zM6.5 7.5h4M6.5 10.5h7M6.5 13h7",
  plug: "M7.5 3v4M12.5 3v4M5.5 7h9v2.500a4.500 4.500 0 0 1-9 0zM10 14v3.500",
  key: "M12.500 11a4 4 0 1 0-3.700-2.500L3.500 13.800v2.700h2.700v-2h2v-2l1.300-1.300a4 4 0 0 0 3 .8zM13.200 6.800h.01",
  home: "M3.500 9L10 3.500 16.500 9M5 8v8.500h10V8M8.300 16.500v-4.500h3.400v4.500",
  globe: "M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM3 10h14M10 3c2.200 2 3.200 4.400 3.200 7s-1 5-3.200 7c-2.200-2-3.200-4.400-3.200-7s1-5 3.200-7z",
  chart: "M3.500 16.500h13M6 13.500V10M10 13.500V5M14 13.500V8",
  radar: "M10 3a7 7 0 1 0 7 7M10 6.500a3.500 3.500 0 1 0 3.500 3.500M10 10l5-5",
  answer: "M3.500 4.500h13v9h-7L6 16.500v-3H3.500zM6.800 7.800h6.400M6.800 10.500h4",
  code: "M7 6l-4 4 4 4M13 6l4 4-4 4",
  pen: "M12.800 4.200l3 3-8.600 8.600-3.700.7.700-3.700zM11 6l3 3",
  shield: "M10 3l6 2v4.500c0 3.500-2.500 6-6 7.500-3.500-1.500-6-4-6-7.500V5zM7.500 10l1.800 1.800 3.200-3.400",
  copy: "M7.500 7.500h9v9h-9zM4.500 12.500h-1v-9h9v1",
  marker: "M12.5 3.5l4 4-7 7H6.8l-1.3-1.3v-2.7zM4 17h12",
} as const;
export type IconName = keyof typeof PATHS;

export const Icon = ({ name, size = 18 }: { name: IconName; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={name === "more" ? 2.2 : 1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={PATHS[name]} /></svg>
);

/** The WePosted logo: a circle with a W cut out of it. The cut is part of the shape, so it works on any colour. */
export const Mark = () => (
  <svg width="18" height="18" viewBox="10 10 80 80" fill="currentColor" aria-hidden><path d="M28.75 18.5 37 56l13-24 13 24 8.250-37.500A38 38 0 1 1 28.750 18.500Z" /></svg>
);

/** The SEO, GEO and Writer agents: tiles in a colour of their own, like the channels' agents. */
export const AgentTile = ({ id, size }: { id: "seo" | "aeo" | "geo" | "writer" | "code"; size?: "s" | "l" }) => <span className={`glyph${size ? ` ${size}` : ""}`} aria-hidden><img src={`/agents/${id}.svg`} width="16" height="16" alt="" /></span>;

export const ORGANIC = [["seo", "SEO agent"], ["aeo", "AEO agent"], ["geo", "GEO agent"], ["writer", "Writer agent"], ["code", "Coding agent"]] as const;

/** Platforms with an icon in public/platforms. */
export const PLATFORM_ICONS = new Set(["beehiiv", "bluesky", "devto", "discord", "dribbble", "facebook", "farcaster", "ghost", "github", "googlebusiness", "hashnode", "hubspot", "instagram", "kick", "lemmy", "linkedin", "linkedinpages", "listmonk", "mastodon", "medium", "mewe", "nostr", "pinterest", "producthunt", "reddit", "skool", "slack", "substack", "telegram", "threads", "tiktok", "tumblr", "twitch", "vk", "webflow", "webhook", "whop", "wix", "wordpress", "x", "youtube"]);
/** A platform's icon: a tile in its own colour. Platforms without one show their first letter. */
export const Glyph = ({ id, name, bare, size }: { id: string; name: string; bare?: boolean; size?: "s" | "l" }) => (
  <span className={`glyph${bare ? " bare" : ""}${size ? ` ${size}` : ""}`} aria-hidden>
    {PLATFORM_ICONS.has(id) ? <img src={`/platforms/${id}.svg`} width="16" height="16" alt="" /> : name[0]}
  </span>
);
