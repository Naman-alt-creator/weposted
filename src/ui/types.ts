// What the API sends to the screens: the server's own types after a trip through JSON.
import type { bestTimes, overview, topPosts } from "@/core/analytics";
import type { publicAccount } from "@/core/accounts";
import type { getBrand, present } from "@/core/versions";
import type { listLessons } from "@/core/learn";
import type { weekSummary } from "@/core/summary";
import type { approveWeek, showWeek } from "@/core/week";
import type { fits, mediaSummary, usedIn } from "@/core/library";
import type { Timing } from "@/db/schema";
import type { showMedia } from "@/ops/content";
import type { showStrategy } from "@/ops/strategy";
import type { Field, Format } from "@/platforms/types";

export type Json<T> = T extends Date ? string : T extends (infer U)[] ? Json<U>[] : T extends object ? { [K in keyof T]: Json<T[K]> } : T;
type Out<F extends (...a: never[]) => unknown> = Json<Awaited<ReturnType<F>>>;

export type Version = Out<typeof present>[number];
export type Media = Out<typeof showMedia>;
export type Account = Out<typeof publicAccount>;
export type Brand = Out<typeof getBrand>;
export type Strategy = Out<typeof showStrategy>;
export type Week = Out<typeof showWeek>;
export type Summary = Out<typeof weekSummary>;
export type Lesson = Out<typeof listLessons>[number];
export type WeekApproval = Out<typeof approveWeek>;
export type Overview = Out<typeof overview>;
export type TopPost = Out<typeof topPosts>[number];
export type BestTimes = Out<typeof bestTimes>;
export type Slot = { weekday: number; time: string; platform: string | null };
export type Post = { id: string; title: string; body: string; mediaIds: string[]; media: Media[]; pillar: string; firstComment: string; updatedAt: string; versions: Version[] };
export type PostSummary = { id: string; title: string; body: string; pillar: string; mediaIds: string[]; updatedAt: string; versions: { id: string; platform: string; status: Version["status"]; scheduledAt: string | null }[] };
export type SettingSchema = { properties?: Record<string, { type?: string; enum?: string[]; title?: string; description?: string; default?: unknown }>; required?: string[] };
export type PlatformInfo = {
  id: string; name: string; group: "social" | "blog" | "community" | "other"; connected: boolean; publishing: "api" | "assisted"; maxText: number; formats: (Format & { needsTitle: boolean })[]; metrics: string[]; tracksFollowers: boolean; firstComment: boolean;
  settings: SettingSchema | null; settingsWithChoices: string[]; connect: { type: "sign_in" | "fields"; fields: Field[]; available: boolean };
};
export type Platforms = { sandbox: boolean; platforms: PlatformInfo[] };
export type Workspace = { id: string; name: string; timezone: string; pillars: string[]; signatures: { name: string; text: string }[] };
export type Counts = { scheduled: number; attention: number; published: number; drafts: number };
export type Template = { id: string; name: string; body: string; pillar: string; used: number };
export type PostingSet = { id: string; name: string; platforms: string[]; timing: Timing; firstComment: string; signature: string };
export type MediaDetails = Media & { fits: Json<ReturnType<typeof fits>>; usedIn: Out<typeof usedIn> };
export type MediaSummary = Out<typeof mediaSummary>;
export type Notice = { id: string; type: string; title: string; body: string; postId: string | null; readAt: string | null; createdAt: string };
export type ApiKey = { id: string; name: string; prefix: string; scopes: string[]; lastUsedAt: string | null; createdAt: string };
