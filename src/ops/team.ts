import { z } from "zod";
import { askClient, closeLink, deleteBrand, invite, join, listBrands, listLinks, openBrand, removeMember, showTeam, uninvite } from "@/core/team";
import { op } from "./define";

export const teamOps = [
  op({
    name: "brands.list", summary: "List the brands you can open. An API key always works in the brand it was made in.", scope: "read", method: "GET", path: "/brands",
    input: z.object({}), run: (ctx) => listBrands(ctx.userId, ctx.workspaceId),
  }),
  op({
    name: "brands.open", summary: "Open another of your brands.", scope: "account", method: "POST", path: "/brands/{id}/open", withoutWorkspace: true,
    input: z.object({ id: z.string() }), run: (ctx, i) => openBrand(ctx.userId, i.id),
  }),
  op({
    name: "workspace.delete", summary: "Delete the open brand with its posts, channels and files. Posts that are already out stay up.", scope: "account", method: "POST", path: "/workspace/delete", destructive: true,
    input: z.object({ name: z.string().describe("The brand's name, to be sure") }), run: (ctx, i) => deleteBrand(ctx.workspaceId, ctx.userId, i.name),
  }),
  op({
    name: "team.list", summary: "List who works in this brand and open invites.", scope: "account", method: "GET", path: "/team",
    input: z.object({}), run: (ctx) => showTeam(ctx.workspaceId, ctx.userId),
  }),
  op({
    name: "team.invite", summary: "Make a link that adds one teammate to this brand. It works once, for 7 days.", scope: "account", method: "POST", path: "/team/invites",
    input: z.object({ name: z.string().trim().min(1).max(80).describe("Who it is for") }), run: (ctx, i) => invite(ctx.workspaceId, ctx.userId, i.name),
  }),
  op({
    name: "team.uninvite", summary: "Turn off an invite link.", scope: "account", method: "DELETE", path: "/team/invites/{id}", destructive: true,
    input: z.object({ id: z.string() }), run: (ctx, i) => uninvite(ctx.workspaceId, ctx.userId, i.id),
  }),
  op({
    name: "team.join", summary: "Join a brand with an invite link.", scope: "account", method: "POST", path: "/team/join", withoutWorkspace: true,
    input: z.object({ token: z.string().max(300) }), run: (ctx, i) => join(ctx.userId, i.token),
  }),
  op({
    name: "team.remove", summary: "Remove a teammate from this brand, or leave it yourself.", scope: "account", method: "DELETE", path: "/team/members/{userId}", destructive: true,
    input: z.object({ userId: z.string() }), run: (ctx, i) => removeMember(ctx.workspaceId, ctx.userId, i.userId),
  }),
  op({
    name: "approvals.list", summary: "List open approval links and how far each client got.", scope: "read", method: "GET", path: "/approvals",
    input: z.object({}), run: (ctx) => listLinks(ctx.workspaceId),
  }),
  op({
    name: "approvals.create", summary: "Make a link where a client reads posts and approves them or asks for changes, without an account. It schedules nothing.", scope: "write", method: "POST", path: "/approvals",
    input: z.object({
      name: z.string().trim().min(1).max(80).describe("What the client sees as the title, e.g. Posts for the first week of May"),
      postIds: z.array(z.string()).min(1).max(50), days: z.int().min(1).max(60).default(14).describe("How long the link works"),
    }), run: (ctx, i) => askClient(ctx.workspaceId, ctx.userId, i),
  }),
  op({
    name: "approvals.close", summary: "Turn off an approval link. Answers already given stay.", scope: "write", method: "DELETE", path: "/approvals/{id}", destructive: true,
    input: z.object({ id: z.string() }), run: (ctx, i) => closeLink(ctx.workspaceId, i.id),
  }),
];
