import { z } from "zod";
import { weekSummary } from "@/core/summary";
import { isDay } from "@/core/time";
import { approveWeek, dropWeekPost, moveWeekPost, planWeek, showWeek } from "@/core/week";
import { parseTime } from "./content";
import { op } from "./define";
import { getWorkspace } from "./workspace";

const week = z.string().refine(isDay, "Use a day such as 2027-01-04.").describe("Any day in the week, e.g. 2027-01-04. Weeks start on Monday");
const id = z.string().describe("The id of the post's place in the week, from week.get");

export const weekOps = [
  op({
    name: "week.get", summary: "Get a planned week: its posts with times, texts for each channel and anything to check. state is none, writing, ready, approved or failed. needs says what is missing before a week can be planned.", scope: "read", method: "GET", path: "/week",
    input: z.object({ week: week.optional() }),
    run: (ctx, i) => showWeek(ctx.workspaceId, i.week),
  }),
  op({
    name: "week.summary", summary: "How a finished week went, last week unless you name another: what was published, its numbers next to the week before, the post with the most engagement, what didn't go out and what was learned from edits. A number is null when no platform reported it.", scope: "read", method: "GET", path: "/week/summary",
    input: z.object({ week: week.optional() }),
    run: (ctx, i) => weekSummary(ctx.workspaceId, i.week),
  }),
  op({
    name: "week.plan", summary: "Plan this week or next week from the approved strategy: pick ideas and times, then write every post for each connected channel. Runs in the background, so look at week.get until state is ready. Call it again to retry posts that failed. Schedules nothing.", scope: "write", method: "POST", path: "/week/plan",
    input: z.object({ week: week.optional() }),
    run: async (ctx, i) => showWeek(ctx.workspaceId, await planWeek(ctx.workspaceId, i.week)),
  }),
  op({
    name: "week.approve", summary: "Approve a planned week: schedules every post in it at its planned time. Publishes for real, so only use it when the person has read the posts. Posts whose time has passed move to the next free one. Reports any version that couldn't be scheduled.", scope: "publish", method: "POST", path: "/week/approve",
    input: z.object({ week }),
    async run(ctx, i) {
      const done = await approveWeek(ctx.workspaceId, i.week);
      return { ...done, week: await showWeek(ctx.workspaceId, i.week) };
    },
  }),
  op({
    name: "week.move", summary: "Change when a post in a planned week goes out, before the week is approved.", scope: "write", method: "PATCH", path: "/week/posts/{id}",
    input: z.object({ id, at: z.string().describe("2027-01-05T09:00 in the workspace timezone, or a time with an offset") }),
    async run(ctx, i) {
      const at = parseTime(i.at, (await getWorkspace(ctx.workspaceId)).timezone);
      return showWeek(ctx.workspaceId, await moveWeekPost(ctx.workspaceId, i.id, at));
    },
  }),
  op({
    name: "week.remove", summary: "Take a post out of a planned week. Its text stays in the drafts.", scope: "write", method: "DELETE", path: "/week/posts/{id}", input: z.object({ id }),
    run: async (ctx, i) => showWeek(ctx.workspaceId, await dropWeekPost(ctx.workspaceId, i.id)),
  }),
];
