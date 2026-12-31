import { z } from "zod";
import { askClient, closeLink, deleteBrand, listBrands, listLinks, openBrand } from "@/core/team";
import { deleteAccount, exportBrand, updateAccount } from "@/core/my-account";
import { op } from "./define";

export const teamOps = [
  op({
    name: "brands.list", summary: "Show the brand you work on. An API key always works in the brand it was made in.", scope: "read", method: "GET", path: "/brands",
    input: z.object({}), run: (ctx) => listBrands(ctx.userId, ctx.workspaceId),
  }),
  op({
    name: "brands.open", summary: "Open another brand you made before WePosted kept to one for each person.", scope: "account", method: "POST", path: "/brands/{id}/open", withoutWorkspace: true,
    input: z.object({ id: z.string() }), run: (ctx, i) => openBrand(ctx.userId, i.id),
  }),
  op({
    name: "workspace.delete", summary: "Delete the open brand with its posts, channels and files. Posts that are already out stay up.", scope: "account", method: "POST", path: "/workspace/delete", destructive: true,
    input: z.object({ name: z.string().describe("The brand's name, to be sure") }), run: (ctx, i) => deleteBrand(ctx.workspaceId, ctx.userId, i.name),
  }),
  op({
    name: "workspace.export", summary: "Get a copy of everything made in the open brand: posts, strategy, articles, checks and links to the files, which work for a day.", scope: "account", method: "GET", path: "/workspace/export",
    input: z.object({}), run: (ctx) => exportBrand(ctx.workspaceId, ctx.userId),
  }),
  op({
    name: "account.update", summary: "Change your own name.", scope: "account", method: "PATCH", path: "/account", withoutWorkspace: true,
    input: z.object({ name: z.string().trim().min(1).max(80).optional() }),
    run: (ctx, i) => updateAccount(ctx.userId, i),
  }),
  op({
    name: "account.delete", summary: "Delete your account with every brand you own, and end a paid plan. Posts that are already out stay up.", scope: "account", method: "POST", path: "/account/delete", destructive: true, withoutWorkspace: true,
    input: z.object({ email: z.string().max(320).describe("Your email address, to be sure") }), run: (ctx, i) => deleteAccount(ctx.userId, i.email),
  }),
  op({
    name: "approvals.list", summary: "List open approval links and how far each reader got.", scope: "read", method: "GET", path: "/approvals",
    input: z.object({}), run: (ctx) => listLinks(ctx.workspaceId),
  }),
  op({
    name: "approvals.create", summary: "Make a link where someone else reads posts and approves them or asks for changes, without an account. It publishes nothing.", scope: "write", method: "POST", path: "/approvals",
    input: z.object({
      name: z.string().trim().min(1).max(80).describe("What they see as the title, e.g. Posts for the first week of May"),
      postIds: z.array(z.string()).min(1).max(50), days: z.int().min(1).max(60).default(14).describe("How long the link works"),
    }), run: (ctx, i) => askClient(ctx.workspaceId, ctx.userId, i),
  }),
  op({
    name: "approvals.close", summary: "Turn off an approval link. Answers already given stay.", scope: "write", method: "DELETE", path: "/approvals/{id}", destructive: true,
    input: z.object({ id: z.string() }), run: (ctx, i) => closeLink(ctx.workspaceId, i.id),
  }),
];
