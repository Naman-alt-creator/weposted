import Link from "next/link";
import { Head } from "@/ui/head";
export default function NotFound() {
  return <><Head title="We couldn't find that" /><div className="page"><div className="empty"><p>It may have been deleted.</p><Link className="btn primary" href="/drafts">Go to your drafts</Link></div></div></>;
}
