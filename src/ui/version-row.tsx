import Link from "next/link";
import { nameOf, needsPerson, STATUS, when } from "./format";
import { Glyph } from "./icons";
import type { Version } from "./types";

/** One platform version in a list, linking to it in the editor. `also` holds the same post's versions that go out with it. */
export function VersionRow({ v, also = [], timezone }: { v: Version; also?: Version[]; timezone: string }) {
  const at = v.publishedAt ?? v.scheduledAt;
  return (
    <li>
      <Link className="row" href={`/create/${v.postId}?version=${v.id}`}>
        <Glyph id={v.platform} name={v.platformName} />
        <span className="grow"><span className="title clip" style={{ display: "block" }}>{nameOf({ title: v.postTitle, body: v.content.title || v.content.text || v.content.parts[0] })}</span>
          <span className="muted clip" style={{ display: "block" }}>{needsPerson(v.status) && v.error ? v.error.message : also.length ? [v, ...also].map((x) => x.platformName).join(", ") : `${v.platformName}${v.account ? `, ${v.account.handle}` : ""}`}</span></span>
        <span className={`meta${needsPerson(v.status) ? " alert" : ""}`}>{needsPerson(v.status) ? STATUS[v.status] : at ? when(at, timezone) : STATUS[v.status]}</span>
      </Link>
    </li>
  );
}
