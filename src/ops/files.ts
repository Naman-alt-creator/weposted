import { z } from "zod";
import { contextFile, contextFiles } from "@/core/files";
import { op } from "./define";

export const fileOps = [
  op({
    name: "files.list", summary: "List the brand's context files: product information, positioning, competitors, marketing strategy, content strategy, brand voice, content pillars, channel rules, what was learned from edits and signatures.", scope: "read", method: "GET", path: "/files", input: z.object({}),
    run: async (ctx) => ({ files: (await contextFiles(ctx.workspaceId)).map(({ markdown: _, ...f }) => f) }),
  }),
  op({
    name: "files.get", summary: "Read one context file as Markdown. waiting means it shows a strategy that isn't approved yet. Files are made from the settings: change them with strategy.update, brand.update, workspace.update or agents.update.", scope: "read", method: "GET", path: "/files/{name}",
    input: z.object({ name: z.string().min(1).max(80).describe("The file's name, e.g. brand-voice.md") }),
    run: (ctx, i) => contextFile(ctx.workspaceId, i.name),
  }),
];
