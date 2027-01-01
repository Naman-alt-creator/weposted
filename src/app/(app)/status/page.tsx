import { notFound } from "next/navigation";
import { runsServer } from "@/core/access";
import { launchSettings, serverStatus } from "@/core/status";
import { load, viewer } from "@/server/page";
import { Head } from "@/ui/head";
import { State } from "@/ui/state";
import type { Workspace } from "@/ui/types";

export const metadata = { title: "Server status" };

/** Only for whoever runs this server. To anyone else there is nothing here. */
export default async function StatusPage() {
  const { user } = await viewer();
  if (!runsServer(user.email)) notFound();
  const [s, workspace] = await Promise.all([serverStatus(), load<Workspace>("workspace.get")]);
  const when = (d: Date) => d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: workspace.timezone });
  const behind = !!s.hourly && Date.now() - +s.hourly > 3 * 3600_000;
  const wrong = [s.late && `${s.late} approved ${s.late === 1 ? "post is" : "posts are"} more than 30 minutes late`, s.waiting && `${s.waiting} ${s.waiting === 1 ? "job has" : "jobs have"} waited for over 30 minutes`, behind && "the hourly work has stopped"].filter(Boolean).join(", ");
  const settings = launchSettings(user.email);
  return (
    <>
      <Head title="Server status" meta={s.hourly ? `Hourly work last ran ${when(s.hourly)}` : "The hourly work hasn't run yet"} />
      <div className="page">
        <p><State status={wrong ? "failed" : "published"}>{wrong ? `Needs a look: ${wrong}` : "Posts and background work are on time"}</State></p>
        <div className="facts">
          <div><span className="muted">People</span><b>{s.people}</b></div>
          <div><span className="muted">{s.charges ? "Paying" : "Jobs waiting"}</span><b>{s.charges ? s.paying : s.waiting}</b></div>
          <div><span className="muted">AI cost this month</span><b>${(s.aiCents / 100).toFixed(2)}</b></div>
        </div>
        <section className="section">
          <div><h2>What went wrong</h2><p className="meta">The last 30 days, newest first. You get a notification the first time something happens, then once a day at most.</p></div>
          {s.trouble.length ? (
            <div className="table" tabIndex={0} role="region" aria-label="What went wrong"><table style={{ minWidth: 560 }}>
              <thead><tr><th>Where</th><th>What</th><th className="n">Times</th><th>Last</th></tr></thead>
              <tbody>{s.trouble.map((t) => <tr key={t.id}><td>{t.place}</td><td style={{ overflowWrap: "anywhere" }}>{t.message}</td><td className="n">{t.times}</td><td style={{ whiteSpace: "nowrap" }}>{when(t.lastAt)}</td></tr>)}</tbody>
            </table></div>
          ) : <div className="empty"><b>Nothing went wrong</b><p>If something breaks for anyone, it shows up here.</p></div>}
        </section>
        {settings && <section className="section">
          <div><h2>Before everyone can sign in</h2><p className="meta">Set these in Vercel. Open sign-in last.</p></div>
          <div className="table"><table><tbody>{settings.map(([name, done]) => <tr key={name}><td>{name}</td><td className="n"><State status={done ? "published" : "draft"}>{done ? "Done" : "Not yet"}</State></td></tr>)}</tbody></table></div>
        </section>}
      </div>
    </>
  );
}
