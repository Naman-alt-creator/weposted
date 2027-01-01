import Link from "next/link";
import { load } from "@/server/page";
import { addDays, dayKey, dayName, localInput } from "@/ui/format";
import { CalendarViews } from "@/ui/calendar";
import { Head } from "@/ui/head";
import { Glyph, Icon } from "@/ui/icons";
import { Menu } from "@/ui/menu";
import { Attention, QueueRow } from "@/ui/queue";
import type { Counts, Platforms, Version, Workspace } from "@/ui/types";

const TABS = [["scheduled", "Coming up"], ["published", "Published"], ["attention", "Needs you"]] as const;

/** The calendar as a list: what is coming up, what went out and what needs the person. */
export async function CalendarList({ q }: { q: { list?: string; platform?: string } }) {
  const [{ timezone }, { platforms }, counts] = await Promise.all([load<Workspace>("workspace.get"), load<Platforms>("platforms.list"), load<Counts>("home.counts")]);
  const list = TABS.find(([id]) => id === q.list)?.[0] ?? "scheduled";
  const channel = platforms.find((p) => p.id === q.platform);
  const [items, waiting] = await Promise.all([load<Version[]>("versions.list", { list, platform: channel?.id }), list === "scheduled" ? load<Version[]>("versions.list", { list: "attention", platform: channel?.id, limit: 3 }) : []]);
  const href = (o: { list?: string; platform?: string }) => `/calendar?${new URLSearchParams(Object.entries({ view: "list", list, platform: channel?.id, ...o }).filter((e): e is [string, string] => !!e[1]))}`;
  const today = dayKey(new Date().toISOString(), timezone);
  // Same post, same minute: one row. Then one table for each day.
  const days = new Map<string, Map<string, Version[]>>();
  if (list !== "attention") for (const v of items) {
    const at = localInput((v.publishedAt ?? v.scheduledAt)!, timezone);
    const day = days.get(at.slice(0, 10)) ?? new Map<string, Version[]>();
    day.set(`${v.postId}${at}`, [...(day.get(`${v.postId}${at}`) ?? []), v]);
    days.set(at.slice(0, 10), day);
  }
  const label = (d: string) => `${d === today ? "Today · " : d === addDays(today, 1) ? "Tomorrow · " : ""}${dayName(d)}`;
  return (
    <>
      <Head title="Calendar">
        <Menu align="end" label={<>{channel?.name ?? "All channels"}<Icon name="down" size={14} /></>}>
          {[{ id: "", name: "All channels" }, ...platforms.filter((p) => p.connected || p.id === channel?.id)].map((p) => <Link key={p.id} className="opt" aria-current={(channel?.id ?? "") === p.id || undefined} href={href({ platform: p.id })}>{p.id && <Glyph id={p.id} name={p.name} bare />}{p.name}</Link>)}
        </Menu>
        <CalendarViews view="list" platform={channel?.id} />
      </Head>
      <div className="page mid">
        <nav className="tabs" aria-label="Lists">{TABS.map(([id, text]) => <Link key={id} href={href({ list: id })} aria-current={id === list ? "page" : undefined}>{text}<span className="meta num">{counts[id]}</span></Link>)}</nav>
        {(list === "attention" ? items : waiting).map((v) => <Attention key={v.id} v={v} timezone={timezone} />)}
        {[...days].map(([d, rows]) => (
          <section className="section" key={d}><h2>{label(d)}</h2>
            <div className="table list"><table aria-label={label(d)} style={{ tableLayout: "fixed" }}>
              <colgroup><col style={{ width: 90 }} /><col /><col style={{ width: 170 }} /><col style={{ width: 140 }} /><col style={{ width: 70 }} /></colgroup>
              <thead className="sr"><tr><th>Time</th><th>Post</th><th>Channels</th><th>Status</th><th>Actions</th></tr></thead>
              <tbody>{[...rows].map(([key, vs]) => <QueueRow key={key} list={vs} timezone={timezone} />)}</tbody>
            </table></div></section>
        ))}
        {!items.length && <div className="empty"><b>{list === "attention" ? "Nothing needs you" : list === "published" ? "Nothing published yet" : "Nothing is coming up"}</b><p>{list === "attention" ? "If a post fails, or a channel needs you to publish by hand, it shows up here." : list === "published" ? "Posts move here once they're live." : "Write a post and pick a time, or add it to your queue."}</p>{list !== "attention" && <Link className="btn primary" href="/compose">Write a post</Link>}</div>}
        <p className="meta">Times are in {timezone.replaceAll("_", " ")}. <Link className="link" href="/settings/workspace">Change your posting times</Link>. &ldquo;Needs you&rdquo; means the channel can&apos;t publish by itself. You get a reminder with the text ready to paste.</p>
      </div>
    </>
  );
}
