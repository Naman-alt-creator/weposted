import { z } from "zod";
import { listLessons, removeLesson, rewordLesson } from "@/core/learn";
import { op } from "./define";

const id = z.string();
export const lessonOps = [
  op({
    name: "lessons.list", summary: "List the writing preferences WePosted learned from the person's edits. All AI writing follows them.", scope: "read", method: "GET", path: "/lessons", input: z.object({}),
    run: async (ctx) => ({ lessons: await listLessons(ctx.workspaceId) }),
  }),
  op({
    name: "lessons.update", summary: "Reword a learned writing preference.", scope: "write", method: "PATCH", path: "/lessons/{id}",
    input: z.object({ id, rule: z.string().trim().min(3).max(200) }),
    run: (ctx, i) => rewordLesson(ctx.workspaceId, i.id, i.rule),
  }),
  op({
    name: "lessons.remove", summary: "Stop following a learned writing preference. It won't be learned again.", scope: "write", method: "DELETE", path: "/lessons/{id}", input: z.object({ id }),
    async run(ctx, i) { await removeLesson(ctx.workspaceId, i.id); return { removed: true }; },
  }),
];
