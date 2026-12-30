/**
 * How each network's own post composer looks: its words, buttons, icons and colours, light then dark.
 * LinkedIn and X were read off the real thing on 2026-12-25; Bluesky, Mastodon, Lemmy, Dev.to and listmonk use the words in their
 * published code. The others are from knowledge of the product and drift when it changes: fix them here, nowhere else.
 */
type Colour = string | [light: string, dark: string];
export type Tool = "image" | "gif" | "smile" | "poll" | "later" | "tag" | "pin" | "megaphone" | "lock" | "badge" | "plus" | "video" | "clip" | "link" | "audio" | "camera" | "hash" | "warn" | "list" | "bold" | "italic" | "quote" | "code" | "heading" | "text" | "gift" | "sticker" | "bits" | "at" | "down" | "close" | "back" | "globe" | "eye" | "comment" | "rings" | "people" | "send" | "clock" | "person" | "pencil" | "right";
export type Look = {
  bg: Colour; ink: Colour; sub: Colour; line: Colour; soft: Colour; go: Colour; on: Colour; link?: Colour;
  /** Corner of the window, and of the main button (pill when missing). */
  corner?: number; goCorner?: number; goAs?: "outline" | "text";
  /** Bar across the top. `go` puts the main button there. */
  /** "logo" is the network's own icon. */
  head?: { left?: string; title?: string; right?: string; go?: boolean; mid?: boolean };
  /** Where the account sits: above the text, beside it, or nowhere. */
  who?: "top" | "side"; face?: "square"; nameAfter?: string; nameBefore?: string; handle?: boolean; chips?: [icon: Tool | null, text: string, opens?: boolean][];
  tabs?: string[];
  title?: string; big?: boolean; serif?: boolean; subtitle?: string; cover?: string;
  /** Titles above boxed fields, as in a form. */
  labels?: { title?: string; text?: string };
  /** {handle} becomes the account's own, or your-channel before there is one. */
  say: string; boxed?: boolean; bar?: Tool[]; prose?: boolean; /** Larger words with more room, as on LinkedIn and X. */ roomy?: boolean;
  /** The picture or video leads, and this is what the empty space for it says. */
  drop?: string; dropIcon?: Tool;
  /** Lines under the text. A key shows the answer the person already gave in that setting. */
  rows?: { icon?: Tool; label: string; hint?: string; key?: string }[];
  lead?: string; tools?: Tool[]; dim?: Tool[]; tint?: boolean; addTo?: string;
  foot?: { left?: string[]; clock?: boolean; wide?: boolean };
  count?: "left" | "used"; go_: string;
  as?: "chat" | "code"; /** A chat whose buttons sit under the box. */ under?: boolean;
};

const LINKEDIN: Look = {
  bg: ["#ffffff", "#1b1f23"], ink: ["#191919", "#e9e9ea"], sub: ["#666666", "#b0b2b5"], line: ["#e8e8e8", "#38434f"], soft: ["#ebebeb", "#38434f"], go: ["#0a66c2", "#71b7fb"], on: ["#ffffff", "#1b1f23"], link: ["#0a66c2", "#71b7fb"], corner: 8,
  who: "top", chips: [["eye", "Post to Anyone", true], ["comment", "Comments: Anyone", true], ["rings", "Add collaborators"]],
  say: "Share your thoughts ...", roomy: true, lead: "Proofread", tools: ["smile", "image", "badge", "plus"], foot: { clock: true }, go_: "Post",
};
const PAPER = { bg: ["#ffffff", "#1a1a1a"], ink: ["#1f1f1f", "#ececec"], sub: ["#6b6b6b", "#a6a6a6"], line: ["#e4e4e4", "#383838"], soft: ["#f1f1f1", "#2b2b2b"], on: "#ffffff" } satisfies Partial<Look>;

export const LOOKS: Record<string, Look> = {
  linkedin: LINKEDIN,
  linkedinpages: { ...LINKEDIN, face: "square" },
  x: {
    bg: ["#ffffff", "#000000"], ink: ["#0f1419", "#e7e9ea"], sub: ["#666666", "#8b98a5"], line: ["#e3e8ea", "#2f3336"], soft: ["#eff3f4", "#202327"], go: ["#141414", "#eff3f4"], on: ["#ffffff", "#0f1419"], link: ["#0f73b8", "#1d9bf0"], corner: 24,
    head: { left: "logo", right: "Drafts" }, who: "side", say: "What's happening?", roomy: true, tools: ["image", "gif", "smile", "poll", "later", "tag", "pin"], dim: ["megaphone", "lock"], go_: "Post",
  },
  threads: {
    bg: ["#ffffff", "#181818"], ink: ["#000000", "#f3f5f7"], sub: ["#737373", "#9a9a9a"], line: ["#e0e0e0", "#323232"], soft: ["#f5f5f5", "#262626"], go: ["#ffffff", "#181818"], on: ["#000000", "#f3f5f7"], link: ["#0068c9", "#4fa8ff"], corner: 16, goCorner: 10, goAs: "outline",
    head: { left: "Cancel", title: "New thread", mid: true }, who: "side", handle: true, nameAfter: "Add a topic", say: "What's new?", tools: ["image", "gif", "smile", "poll", "text", "pin"], tint: false, foot: { left: ["Anyone can reply & quote"] }, addTo: "Add to thread", go_: "Post",
  },
  bluesky: {
    bg: ["#ffffff", "#151d28"], ink: ["#0b0f14", "#ffffff"], sub: ["#526580", "#a5b2c5"], line: ["#dce2ea", "#2c3a4e"], soft: ["#eff2f6", "#232e3e"], go: ["#006aff", "#006aff"], on: "#ffffff", link: ["#006aff", "#5aa3ff"], corner: 12,
    head: { left: "Cancel", right: "Drafts", go: true }, who: "side", say: "What's up?", chips: [["globe", "Anyone can interact", true]], tools: ["image", "gif", "smile"], tint: true, count: "left", go_: "Post",
  },
  mastodon: {
    bg: ["#ffffff", "#181821"], ink: ["#1f1b23", "#ffffff"], sub: ["#625f6b", "#a6a4b5"], line: ["#cfcad8", "#3c3b4c"], soft: ["#f0eefb", "#2b2a3a"], go: ["#5638cc", "#5a5bee"], on: "#ffffff", link: ["#5638cc", "#a5a6ff"], corner: 8, goCorner: 8,
    who: "top", face: "square", handle: true, chips: [["globe", "Public", true], [null, "English", true]], boxed: true, say: "What would you like to say?", tools: ["image", "poll", "warn", "smile"], tint: true, count: "left", go_: "Publish",
  },
  facebook: {
    bg: ["#ffffff", "#252728"], ink: ["#080809", "#e2e5e9"], sub: ["#65686c", "#b0b3b8"], line: ["#ced0d4", "#45474a"], soft: ["#e2e5e9", "#3b3d3e"], go: "#0866ff", on: "#ffffff", link: ["#0064d1", "#5aa7ff"], corner: 8, goCorner: 6,
    head: { title: "Create post", right: "close", mid: true }, who: "top", chips: [["globe", "Public", true]], say: "What's on your mind?", roomy: true, addTo: "Add to your post", tools: ["image", "people", "smile", "pin", "gif"], foot: { wide: true }, go_: "Post",
  },
  mewe: { ...PAPER, go: ["#000000", "#ffffff"], on: ["#ffffff", "#000000"], link: ["#17638c", "#6cc4f0"], corner: 12, head: { title: "Create post", right: "close" }, who: "top", chips: [["globe", "Public", true]], say: "What's on your mind?", tools: ["image", "video", "gif", "poll", "smile"], go_: "Post" } as Look,
  vk: { bg: ["#ffffff", "#19191a"], ink: ["#000000", "#e1e3e6"], sub: ["#667180", "#99a2ad"], line: ["#dce1e6", "#363738"], soft: ["#f0f2f5", "#2c2d2e"], go: ["#006adb", "#e1e3e6"], on: ["#ffffff", "#19191a"], link: ["#2a5885", "#71aaeb"], corner: 12, goCorner: 8, head: { title: "New post", right: "close" }, who: "top", chips: [["globe", "Visible to everyone", true]], say: "What's new?", tools: ["camera", "video", "audio", "clip", "smile"], foot: { wide: true }, go_: "Publish" },
  farcaster: { bg: ["#ffffff", "#17101f"], ink: ["#000000", "#ffffff"], sub: ["#6b6675", "#a79fb5"], line: ["#e6e2ec", "#362b45"], soft: ["#f3f0f7", "#2a2036"], go: "#7c5cd0", on: "#ffffff", link: ["#6944ba", "#b9a2f5"], corner: 12, goCorner: 8, head: { left: "logo", right: "Drafts" }, who: "side", say: "What's happening?", tools: ["image", "gif", "smile", "poll"], count: "left", go_: "Cast" },
  nostr: { bg: ["#ffffff", "#121212"], ink: ["#111111", "#ffffff"], sub: ["#666666", "#aaaaaa"], line: ["#e5e5e5", "#2e2e2e"], soft: ["#f5f5f5", "#222222"], go: ["#8e30eb", "#8e30eb"], on: "#ffffff", link: ["#8424de", "#c58cff"], corner: 12, head: { left: "Cancel" }, who: "side", say: "Say something on nostr…", tools: ["image", "smile", "at"], go_: "Post" },
  tumblr: { bg: ["#ffffff", "#0a2140"], ink: ["#000000", "#ffffff"], sub: ["#5d6673", "#a7b3c4"], line: ["#dfe2e7", "#2b4465"], soft: ["#f0f2f5", "#193355"], go: ["#00b8ff", "#00b8ff"], on: "#001935", link: ["#0073a8", "#5fd0ff"], corner: 8, who: "top", face: "square", title: "Title", big: true, say: "Go ahead, put anything.", rows: [{ label: "#add tags to help people find your post" }], tools: ["text", "image", "gif", "link", "audio", "video"], foot: { left: ["Close"] }, go_: "Post now" },
  googlebusiness: { bg: ["#ffffff", "#1f1f1f"], ink: ["#1f1f1f", "#e3e3e3"], sub: ["#5f6368", "#bdc1c6"], line: ["#c4c7c5", "#444746"], soft: ["#e9eef6", "#303134"], go: ["#0b57d0", "#a8c7fa"], on: ["#ffffff", "#062e6f"], corner: 12, head: { left: "back", title: "Add update", right: "close" }, labels: { text: "Description" }, say: "Add a description", count: "used", drop: "Add photos", rows: [{ label: "Add a button (optional)", hint: "None" }], foot: { left: ["Preview"] }, go_: "Post" },
  instagram: { bg: ["#ffffff", "#212328"], ink: ["#0c1014", "#f5f5f5"], sub: ["#6a717a", "#a2a9b2"], line: ["#dbdfe4", "#363a42"], soft: ["#f0f2f5", "#2b3036"], go: ["#ffffff", "#212328"], on: ["#3a4ed0", "#8a9bff"], link: ["#00376b", "#a9bcff"], corner: 12, goAs: "text", head: { left: "back", title: "Create new post", go: true, mid: true }, who: "top", handle: true, drop: "Drag photos and videos here", say: "Write a caption...", count: "used", rows: [{ label: "Add location", icon: "pin" }, { label: "Add collaborators", icon: "people" }, { label: "Accessibility", icon: "down" }, { label: "Advanced settings", icon: "down" }], go_: "Share" },
  tiktok: { bg: ["#ffffff", "#1e1e1e"], ink: ["#161823", "#f1f1f2"], sub: ["#6a6b73", "#a9aab0"], line: ["#e1e1e4", "#3a3a3c"], soft: ["#f4f4f5", "#2c2c2e"], go: "#dd2349", on: "#ffffff", link: ["#2b5db9", "#8fb8ff"], corner: 8, goCorner: 8, head: { title: "Details" }, drop: "Select video to upload", dropIcon: "video", labels: { text: "Description" }, say: "Share more about your video here...", bar: ["hash", "at"], count: "used", rows: [{ label: "Location", hint: "Search locations" }, { label: "Who can watch this video", hint: "Choose", key: "privacy" }], foot: { left: ["Discard"] }, go_: "Post" },
  youtube: { bg: ["#ffffff", "#282828"], ink: ["#0f0f0f", "#f1f1f1"], sub: ["#606060", "#aaaaaa"], line: ["#cccccc", "#4a4a4a"], soft: ["#f2f2f2", "#3a3a3a"], go: ["#0f0f0f", "#f1f1f1"], on: ["#ffffff", "#0f0f0f"], link: ["#065fd4", "#5fb0ff"], corner: 12, head: { title: "Details", right: "close" }, drop: "Drag and drop video files to upload", dropIcon: "video", labels: { title: "Title (required)", text: "Description" }, title: "Add a title that describes your video", say: "Tell viewers about your video", rows: [{ label: "Made for kids", hint: "Choose", key: "madeForKids" }, { label: "Visibility", hint: "Choose", key: "visibility" }], go_: "Next" },
  pinterest: { bg: ["#ffffff", "#1c1c1c"], ink: ["#111111", "#efefef"], sub: ["#62625b", "#b5b5ae"], line: ["#cdcdcd", "#4a4a4a"], soft: ["#efefef", "#333333"], go: "#e60023", on: "#ffffff", corner: 16, goCorner: 16, head: { title: "Create Pin", go: true }, drop: "Choose a file or drag and drop it here", labels: { title: "Title", text: "Description" }, title: "Add a title", say: "Add a detailed description", rows: [{ label: "Link", hint: "Add a link" }, { label: "Board", hint: "Choose a board", key: "board" }], go_: "Publish" },
  dribbble: { ...PAPER, go: ["#0d0c22", "#ffffff"], on: ["#ffffff", "#0d0c22"], link: ["#c22f6b", "#ff8dbb"], corner: 8, head: { left: "Cancel", right: "Save as draft", go: true }, title: "Give me a name", big: true, drop: "Drag and drop media, or Browse", say: "Write what went into this shot, tools used, or any other details.", go_: "Continue" } as Look,

  devto: { bg: ["#ffffff", "#171717"], ink: ["#171717", "#f5f5f5"], sub: ["#575757", "#b0b0b0"], line: ["#d6d6d7", "#3d3d3d"], soft: ["#f5f5f5", "#262626"], go: "#3b49df", on: "#ffffff", link: ["#3b49df", "#9aa3ff"], corner: 6, goCorner: 6, head: { title: "Create Post", right: "close" }, cover: "Upload Cover Image", title: "New post title here...", big: true, subtitle: "Add up to 4 tags...", bar: ["bold", "italic", "link", "list", "heading", "quote", "code", "image"], say: "Write your post content here...", foot: { left: ["Save draft"] }, go_: "Publish" },
  hashnode: { bg: ["#ffffff", "#0f172a"], ink: ["#0f172a", "#f1f5f9"], sub: ["#64748b", "#a3b1c6"], line: ["#e2e8f0", "#334155"], soft: ["#f1f5f9", "#1e293b"], go: "#2962ff", on: "#ffffff", link: ["#2254e6", "#8fb0ff"], corner: 12, head: { left: "Saved", right: "Preview", go: true }, cover: "Add Cover", title: "Article Title...", big: true, subtitle: "Add Subtitle", say: "Start writing, or type / for commands", prose: true, go_: "Publish" },
  medium: { bg: ["#ffffff", "#191919"], ink: ["#242424", "#ededed"], sub: ["#6b6b6b", "#a8a8a8"], line: ["#f0f0f0", "#333333"], soft: ["#f2f2f2", "#2a2a2a"], go: "#1a8917", on: "#ffffff", corner: 8, head: { left: "Draft", go: true }, title: "Title", big: true, serif: true, say: "Tell your story…", prose: true, go_: "Publish" },
  webflow: { ...PAPER, go: "#146ef5", on: "#ffffff", link: ["#146ef5", "#7db0ff"], corner: 8, goCorner: 4, head: { title: "New item", go: true }, labels: { title: "Name", text: "Content" }, say: "Write the article…", prose: true, go_: "Publish" } as Look,
  wix: { ...PAPER, go: "#116dff", on: "#ffffff", link: ["#116dff", "#7fb0ff"], corner: 8, goCorner: 18, head: { left: "Back", right: "Preview", go: true }, title: "Add a catchy title", big: true, say: "Write your blog post here…", prose: true, go_: "Publish" } as Look,
  hubspot: { ...PAPER, go: ["#c93700", "#ff7a59"], on: ["#ffffff", "#1a0a00"], link: ["#0068b1", "#7fd1de"], corner: 8, goCorner: 4, head: { left: "Exit", right: "Preview", go: true }, cover: "Add featured image", title: "Blog post title", big: true, say: "Start writing…", prose: true, go_: "Publish" } as Look,
  ghost: { bg: ["#ffffff", "#15171a"], ink: ["#15171a", "#f4f5f6"], sub: ["#626d79", "#a5afba"], line: ["#e6e9eb", "#2f343a"], soft: ["#f1f3f4", "#24282d"], go: ["#ffffff", "#15171a"], on: ["#157f2b", "#30cf43"], corner: 8, goAs: "text", head: { left: "Posts", title: "Draft - Saved", right: "Preview", go: true }, cover: "Add feature image", title: "Post title", big: true, say: "Begin writing your post...", prose: true, go_: "Publish" },
  wordpress: { bg: ["#ffffff", "#1e1e1e"], ink: ["#1e1e1e", "#f0f0f0"], sub: ["#646464", "#a7a7a7"], line: ["#dddddd", "#3c3c3c"], soft: ["#f0f0f0", "#2c2c2c"], go: "#3858e9", on: "#ffffff", link: ["#3858e9", "#93a6ff"], corner: 8, goCorner: 2, head: { left: "plus", right: "Save draft", go: true }, title: "Add title", big: true, say: "Type / to choose a block", prose: true, go_: "Publish" },
  substack: { bg: ["#ffffff", "#1a1a1a"], ink: ["#363737", "#ededed"], sub: ["#6f6f6f", "#a8a8a8"], line: ["#e6e6e6", "#353535"], soft: ["#f3f3f3", "#292929"], go: "#ff6719", on: "#1a0a00", link: ["#b84300", "#ff9a66"], corner: 8, goCorner: 8, head: { left: "Saved", right: "Preview", go: true }, bar: ["bold", "italic", "code", "link", "image", "audio", "video", "quote", "list"], title: "Title", big: true, subtitle: "Add a subtitle…", say: "Start writing...", prose: true, go_: "Continue" },
  "substack:note": { bg: ["#ffffff", "#1a1a1a"], ink: ["#363737", "#ededed"], sub: ["#6f6f6f", "#a8a8a8"], line: ["#e6e6e6", "#353535"], soft: ["#f3f3f3", "#292929"], go: "#ff6719", on: "#1a0a00", link: ["#b84300", "#ff9a66"], corner: 12, goCorner: 8, head: { left: "logo" }, who: "side", say: "What's on your mind?", tools: ["image", "gif", "video", "link"], go_: "Post" },
  beehiiv: { ...PAPER, go: ["#111827", "#ffd100"], on: ["#ffffff", "#111827"], link: ["#9a5b00", "#ffd94d"], corner: 8, goCorner: 8, head: { left: "Compose", go: true }, cover: "Add thumbnail", title: "Add a title", big: true, subtitle: "Add a subtitle", say: "Write something, or press / for commands", prose: true, go_: "Review" } as Look,
  listmonk: { bg: ["#ffffff", "#1c1c1c"], ink: ["#323232", "#eeeeee"], sub: ["#666666", "#aaaaaa"], line: ["#d9d9d9", "#444444"], soft: ["#f3f3f3", "#2d2d2d"], go: ["#0055d4", "#3d86ff"], on: ["#ffffff", "#001a41"], corner: 4, goCorner: 3, head: { title: "New campaign" }, tabs: ["Campaign", "Content", "Archive"], labels: { title: "Subject", text: "Content" }, title: "Subject", say: "Content", foot: { left: ["Save changes"] }, go_: "Schedule campaign" },

  skool: { bg: "#ffffff", ink: "#202124", sub: "#6b6d72", line: "#e4e4e4", soft: "#f1f1f1", go: "#f8d481", on: "#202124", link: "#2e6bd0", corner: 10, goCorner: 4, who: "top", nameBefore: "Posting in", title: "Title", big: true, say: "Write something...", tools: ["clip", "link", "video", "poll", "smile", "gif"], foot: { left: ["Select a category", "CANCEL"] }, go_: "POST" },
  whop: { ...PAPER, go: ["#1754d8", "#1754d8"], link: ["#1754d8", "#8fb0ff"], corner: 12, goCorner: 8, head: { title: "Create post", right: "close" }, who: "top", title: "Title", say: "What's on your mind?", tools: ["image", "video", "gif", "poll", "smile"], go_: "Post" } as Look,
  reddit: { bg: ["#ffffff", "#0e1113"], ink: ["#181c1f", "#eef1f3"], sub: ["#5c6c74", "#8ba2ad"], line: ["#cdd6da", "#33464c"], soft: ["#e5ebee", "#2a3236"], go: ["#0a449b", "#115bca"], on: "#ffffff", link: ["#0a449b", "#7cb0ff"], corner: 16, head: { title: "Create post", right: "Drafts" }, chips: [[null, "{handle}", true]], tabs: ["Text", "Images & Video", "Link", "Poll"], labels: {}, title: "Title*", bar: ["bold", "italic", "link", "image", "video", "list", "quote", "code"], say: "Body text (optional)", foot: { left: ["Save Draft"] }, go_: "Post" },
  lemmy: { bg: ["#ffffff", "#222222"], ink: ["#212529", "#dee2e6"], sub: ["#5f676e", "#aab0b5"], line: ["#ced4da", "#444444"], soft: ["#f1f3f5", "#303030"], go: ["#14854f", "#17824f"], on: "#ffffff", link: ["#14754a", "#5fd39b"], corner: 6, goCorner: 6, head: { title: "Create post" }, labels: { title: "Title", text: "Body" }, title: "Title", bar: ["bold", "italic", "link", "smile", "image", "heading", "list", "quote", "code"], say: "Body", rows: [{ label: "Community", hint: "Select a community", key: "community" }], foot: { left: ["Preview"] }, go_: "Create" },
  producthunt: { bg: ["#ffffff", "#1a1a1a"], ink: ["#21293c", "#f0f0f0"], sub: ["#5f6675", "#a9adb8"], line: ["#e2e4e9", "#383838"], soft: ["#f3f4f6", "#2a2a2a"], go: "#ff6154", on: "#2b0a06", link: ["#c4321f", "#ff9a90"], corner: 12, head: { title: "Start new thread", right: "close" }, labels: { title: "Title", text: "Details" }, title: "What do you want to talk about?", say: "Share what you're thinking", bar: ["bold", "italic", "list", "link", "image"], go_: "Post" },
  "producthunt:launch": { bg: ["#ffffff", "#1a1a1a"], ink: ["#21293c", "#f0f0f0"], sub: ["#5f6675", "#a9adb8"], line: ["#e2e4e9", "#383838"], soft: ["#f3f4f6", "#2a2a2a"], go: "#ff6154", on: "#2b0a06", link: ["#c4321f", "#ff9a90"], corner: 12, head: { title: "Tell us more about this launch" }, labels: { title: "Tagline", text: "Description" }, title: "Concise and descriptive tagline for the launch", say: "Short description of the launch", foot: { left: ["Save as draft"] }, go_: "Next step" },
  github: { bg: ["#ffffff", "#0d1117"], ink: ["#1f2328", "#f0f6fc"], sub: ["#59636e", "#9198a1"], line: ["#d1d9e0", "#3d444d"], soft: ["#f6f8fa", "#151b23"], go: ["#1f883d", "#238636"], on: "#ffffff", link: ["#0969da", "#4493f8"], corner: 6, goCorner: 6, head: { title: "Start a new discussion" }, labels: { title: "Add a title *", text: "Add a body *" }, title: "Title", bar: ["heading", "bold", "italic", "quote", "code", "link", "list", "at"], say: "Ask a question, start a conversation, or make an announcement", rows: [{ label: "Category", hint: "Choose a category", key: "category" }], go_: "Start discussion" },

  twitch: { bg: ["#ffffff", "#18181b"], ink: ["#0e0e10", "#efeff1"], sub: ["#53535f", "#adadb8"], line: ["#ababb4", "#5c5c66"], soft: ["#efeff1", "#26262c"], go: "#9147ff", on: "#ffffff", link: ["#772ce8", "#bf94ff"], corner: 6, goCorner: 4, as: "chat", say: "Send a message", tools: ["bits", "smile"], under: true, go_: "Chat" },
  kick: { bg: "#0b0e0f", ink: "#ffffff", sub: "#a5adb3", line: "#474f54", soft: "#24272c", go: "#53fc18", on: "#000000", link: "#53fc18", corner: 6, goCorner: 4, as: "chat", say: "Send a message", tools: ["smile"], under: true, go_: "Chat" },
  discord: { bg: ["#ffffff", "#313338"], ink: ["#313338", "#dbdee1"], sub: ["#5c5e66", "#a5a8b0"], line: ["#e1e2e4", "#3f4147"], soft: ["#ebedef", "#383a40"], go: ["#5865f2", "#5865f2"], on: "#ffffff", link: ["#006ce7", "#00a8fc"], corner: 8, as: "chat", say: "Message {handle}", lead: "plus", tools: ["gift", "gif", "sticker", "smile"], go_: "" },
  slack: { bg: ["#ffffff", "#222529"], ink: ["#1d1c1d", "#d1d2d3"], sub: ["#616061", "#ababad"], line: ["#bbbabb", "#565856"], soft: ["#f8f8f8", "#2c2f33"], go: "#007a5a", on: "#ffffff", link: ["#1264a3", "#1d9bd1"], corner: 8, goCorner: 4, as: "chat", bar: ["bold", "italic", "link", "list", "quote", "code"], say: "Message {handle}", tools: ["plus", "text", "smile", "at", "video", "audio"], go_: "send" },
  telegram: { bg: ["#ffffff", "#212121"], ink: ["#000000", "#ffffff"], sub: ["#6a7178", "#aaaaaa"], line: ["#dfe1e5", "#303030"], soft: ["#f1f3f5", "#2b2b2b"], go: "#1f76bd", on: "#ffffff", link: ["#2277bb", "#6ab3f3"], corner: 12, as: "chat", say: "Broadcast a message...", lead: "smile", tools: ["clip"], go_: "send" },
  webhook: { bg: ["#fafafa", "#1a1a1a"], ink: ["#1f1f1f", "#ececec"], sub: ["#6b6b6b", "#a6a6a6"], line: ["#e4e4e4", "#383838"], soft: ["#efefef", "#2b2b2b"], go: "#52525b", on: "#ffffff", corner: 8, as: "code", say: "", go_: "" },
};

/** A network with no look of its own yet gets a plain post box. */
const PLAIN = { ...PAPER, go: ["#1f1f1f", "#ececec"], on: ["#ffffff", "#1f1f1f"], corner: 12, who: "top", say: "Write your post", tools: ["image", "smile", "link"], go_: "Post" } as Look;

/** What changes when a network opens another version of its composer for a format. */
const FORMATS: Record<string, Partial<Look>> = {
  "tiktok:photos": { drop: "Select photos to upload", dropIcon: "image", rows: [{ label: "Location", hint: "Search locations" }, { label: "Who can view this post", hint: "Choose", key: "privacy" }] },
  "instagram:reel": { head: { left: "back", title: "New reel", go: true, mid: true }, dropIcon: "video" },
};

export const lookFor = (platform: string, format?: string): Look => LOOKS[`${platform}:${format}`] ?? { ...(LOOKS[platform] ?? PLAIN), ...FORMATS[`${platform}:${format}`] };

const css = (c: Colour) => (typeof c === "string" ? c : `light-dark(${c[0]}, ${c[1]})`);
/** The colours as custom properties. light-dark() follows the theme the person picked. */
export const colours = (l: Look) => ({
  "--c-bg": css(l.bg), "--c-ink": css(l.ink), "--c-sub": css(l.sub), "--c-line": css(l.line), "--c-soft": css(l.soft), "--c-go": css(l.go), "--c-on": css(l.on), "--c-link": css(l.link ?? l.ink),
  "--c-corner": `${l.corner ?? 12}px`, "--c-go-corner": `${l.goCorner ?? 999}px`,
}) as React.CSSProperties;
