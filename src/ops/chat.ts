import { z } from "zod";
import { updateAgent } from "@/core/agents";
import { deleteChat, getChat, listChats, sendMessage, suggestion } from "@/core/chat";
import { AppError } from "@/core/errors";
import { platform } from "@/platforms";
import { withAiLine } from "@/platforms/blog";
import { addPost, addVersion } from "./content";
import { op } from "./define";

const id = z.string();
export const chatOps = [
  op({ name: "chats.list", summary: "List your own latest chats with WePosted and its channel agents.", scope: "read", method: "GET", path: "/chats", input: z.object({}), run: async (ctx) => ({ chats: await listChats(ctx) }) }),
  op({ name: "chats.get", summary: "Read one of your chats.", scope: "read", method: "GET", path: "/chats/{id}", input: z.object({ id }), run: (ctx, i) => getChat(ctx, i.id) }),
  op({
    name: "chats.send", summary: "Ask WePosted, or one channel's agent, a question or for a post. It knows the strategy, what is planned and the results. It only answers and suggests: use chats.accept to keep a suggestion.", scope: "write", method: "POST", path: "/chats/messages",
    input: z.object({ message: z.string().trim().min(1).max(4000), chatId: id.optional().describe("Go on with this chat. Leave out to start one"), platform: z.string().optional().describe("Start with this channel's agent. Leave out for WePosted as a whole"),
      files: z.array(z.object({ name: z.string().trim().min(1).max(120), text: z.string().trim().min(1).max(12_000) })).max(3).optional().describe("Text files to work from, such as notes or a transcript. They stay with the chat") }),
    run: (ctx, i) => sendMessage(ctx, i),
  }),
  op({
    name: "chats.accept", summary: "Keep a suggestion from a chat: save its post as a draft, or save its rule with that channel's agent. Publishes nothing.", scope: "write", method: "POST", path: "/chats/messages/{id}/accept",
    input: z.object({ id: id.describe("The message with the suggestion"), draft: z.int().min(0).optional().describe("Which post, counting from 0"), rule: z.int().min(0).optional().describe("Which rule, counting from 0") }),
    async run(ctx, i) {
      const { drafts, rules, save } = await suggestion(ctx, i.id);
      const [d, r] = [i.draft === undefined ? undefined : drafts[i.draft], i.rule === undefined ? undefined : rules[i.rule]];
      if (r) {
        await updateAgent(ctx.workspaceId, r.platform, { add: r.rule });
        await save({ rules: rules.map((x) => (x === r ? { ...x, saved: true } : x)) });
        return { saved: r };
      }
      if (!d) throw new AppError("invalid", "Say which draft or rule to keep.");
      if (d.postId) return { postId: d.postId };
      const post = await addPost(ctx, { title: d.title.slice(0, 300), body: d.text, mediaIds: [], pillar: "", firstComment: "" });
      if (d.platform) await addVersion(ctx, { postId: post.id, platform: d.platform, text: withAiLine(platform(d.platform), d.text), title: d.title.slice(0, 300) });
      await save({ drafts: drafts.map((x) => (x === d ? { ...x, postId: post.id } : x)) });
      return { postId: post.id };
    },
  }),
  op({ name: "chats.delete", summary: "Delete one of your chats. Drafts and rules you kept from it stay.", scope: "write", method: "DELETE", path: "/chats/{id}", destructive: true, input: z.object({ id }), async run(ctx, i) { await deleteChat(ctx, i.id); return { deleted: true }; } }),
];
