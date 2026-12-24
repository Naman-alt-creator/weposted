import Link from "next/link";
export default function NotFound() {
  return <div className="section"><h1>We couldn&apos;t find that</h1><p className="muted">It may have been deleted.</p><div><Link className="btn primary" href="/create">Go to your posts</Link></div></div>;
}
