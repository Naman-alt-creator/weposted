import { describe, expect, it } from "vitest";
import { addedFacts } from "@/ai/meaning";
import { mayUse } from "@/core/access";
import { decrypt, encrypt } from "@/core/crypto";
import { isPrivateAddress } from "@/core/safe-fetch";
import { fromZoned, upcomingSlots } from "@/core/time";
import { parseTime } from "@/ops/content";
import { checkVersion } from "@/platforms/check";
import { registerPlatform } from "@/platforms";
import { instagram } from "@/platforms/instagram";
import { linkedin, toLittleText } from "@/platforms/linkedin";
import { substack } from "@/platforms/substack";
import { countThreads, countX, hashtags, mentions } from "@/platforms/text";

// Written, but not offered for now.
registerPlatform(instagram);
registerPlatform(substack);
const content = (text: string, parts: string[] = [], title = "") => ({ title, text, parts });
const codes = (v: Parameters<typeof checkVersion>[0]) => checkVersion(v).issues.map((i) => i.code);

describe("counting", () => {
  it("counts links as 23 and wide characters as 2 on X", () => {
    expect(countX("hello")).toBe(5);
    expect(countX("see https://example.com/a/very/long/path/that/keeps/going")).toBe(4 + 23);
    expect(countX("日本")).toBe(4);
    expect(countX("👩‍👩‍👧‍👦")).toBe(2);
  });
  it("counts emoji by bytes on Threads", () => expect(countThreads("hi 😀")).toBe(3 + 4));
  it("finds hashtags and mentions but not addresses", () => {
    expect(hashtags("#one two#no #2024 #café https://x.test/#frag")).toEqual(["#one", "#café"]);
    expect(mentions("mail me@example.com or @sam")).toEqual(["@sam"]);
  });
});

describe("LinkedIn text", () => {
  it("escapes reserved characters and keeps hashtags working", () => {
    expect(toLittleText("Save (50%) *now* #Growth_x")).toContain("\\(50%\\) \\*now\\*");
    expect(toLittleText("Go #AI")).toBe("Go {hashtag|\\#|AI}");
  });
});

describe("time", () => {
  it("keeps the local time across daylight saving", () => {
    expect(fromZoned(2027, 1, 5, 9, 0, "Europe/London").toISOString()).toBe("2027-01-05T09:00:00.000Z");
    expect(fromZoned(2027, 7, 5, 9, 0, "Europe/London").toISOString()).toBe("2027-07-05T08:00:00.000Z");
    expect(fromZoned(2027, 1, 5, 9, 0, "Asia/Kolkata").toISOString()).toBe("2027-01-05T03:30:00.000Z");
  });
  it("lists queue times in order", () => {
    const [a, b] = [...upcomingSlots([{ weekday: 3, time: "17:00" }, { weekday: 1, time: "09:00" }], "UTC", new Date("2027-01-04T09:00:00Z"), 7)];
    expect([a.toISOString(), b.toISOString()]).toEqual(["2027-01-06T17:00:00.000Z", "2027-01-11T09:00:00.000Z"]);
  });
  it("reads local and exact times and refuses nonsense", () => {
    expect(parseTime("2027-01-05T09:00", "Asia/Kolkata").toISOString()).toBe("2027-01-05T03:30:00.000Z");
    expect(parseTime("2027-01-05T09:00:00Z", "Asia/Kolkata").toISOString()).toBe("2027-01-05T09:00:00.000Z");
    for (const bad of ["2027-02-30T09:00", "tomorrow", "2027-01-05"]) expect(() => parseTime(bad, "UTC")).toThrow(/isn't a time/);
  });
});

describe("checks", () => {
  const image = { kind: "image" as const, mime: "image/png", bytes: 1000, width: 1000, height: 1000, durationMs: null };
  it("needs media on Instagram and the right shape", () => {
    expect(codes({ platform: "instagram", format: "image", content: content("Hi"), media: [] })).toContain("media_missing");
    expect(codes({ platform: "instagram", format: "image", content: content("Hi"), media: [{ ...image, width: 3000 }] })).toContain("media_shape");
    expect(codes({ platform: "instagram", format: "image", content: content("Hi"), media: [image] })).toEqual([]);
  });
  it("checks threads post by post", () => {
    expect(codes({ platform: "x", format: "thread", content: content("", ["one"]), media: [] })).toContain("thread_short");
    expect(codes({ platform: "x", format: "thread", content: content("", ["one", " "]), media: [] })).toContain("empty");
  });
  it("needs a title for a newsletter and warns about avoided words", () => {
    expect(codes({ platform: "substack", format: "article", content: content("Text"), media: [] })).toContain("no_title");
    expect(codes({ platform: "x", format: "post", content: content("We leverage it"), media: [], bannedWords: ["leverage", "verag"] })).toEqual(["banned_word"]);
  });
});

describe("added facts", () => {
  const original = "We grew to 1,200 users in three months. Read https://a.test/post";
  it("accepts the same facts written differently", () => expect(addedFacts(original, content("1200 users, 3 months. https://a.test/post"))).toEqual([]));
  it("reports new numbers, links and mentions", () => {
    expect(addedFacts(original, content("5,000 users! https://b.test @sam")).map((i) => i.code)).toEqual(["new_number", "new_link", "new_mention"]);
  });
  it("ignores list numbering", () => expect(addedFacts(original, content("1. Users\n2. Months")).length).toBe(0));
});

describe("safety", () => {
  it("knows private addresses", () => {
    for (const ip of ["127.0.0.1", "10.1.1.1", "169.254.169.254", "192.168.0.1", "::1", "::ffff:10.0.0.1", "fd00::1"]) expect(isPrivateAddress(ip), ip).toBe(true);
    for (const ip of ["8.8.8.8", "2606:4700:4700::1111"]) expect(isPrivateAddress(ip), ip).toBe(false);
  });
  it("encrypts with a fresh result each time and refuses changed data", () => {
    const a = encrypt("secret");
    expect(a).not.toBe(encrypt("secret"));
    expect(a).not.toContain("secret");
    expect(decrypt(a)).toBe("secret");
    expect(() => decrypt(a.slice(0, -4) + "AAAA")).toThrow();
  });
});

describe("who may sign in", () => {
  const check = (list: string, email?: string) => {
    process.env.WEPOSTED_ALLOWED_EMAILS = list;
    try { return mayUse(email); } finally { delete process.env.WEPOSTED_ALLOWED_EMAILS; }
  };
  it("lets in only listed people and domains", () => {
    expect(check("", "anyone@example.com")).toBe(true);
    expect(check("Ana@Example.com, @team.test", "ana@example.com")).toBe(true);
    expect(check("ana@example.com, @team.test", "BEN@team.test")).toBe(true);
    for (const email of ["ben@example.com", "x@notteam.test", "x@sub.team.test", "ana@example.com.evil.test", "@team.test@evil.test", "", undefined]) expect(check("ana@example.com,@team.test", email), email).toBe(false);
  });
});

describe("LinkedIn numbers", () => {
  it("are offered only when LinkedIn approved the app to read them", () => {
    expect(linkedin.metrics).toEqual([]);
    process.env.LINKEDIN_ANALYTICS = "true";
    try { expect(linkedin.metrics).toContain("impressions"); } finally { delete process.env.LINKEDIN_ANALYTICS; }
  });
});
