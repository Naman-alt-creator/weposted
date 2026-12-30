import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { signedInAsFounder } from "@/server/founder";

export const generateMetadata = async (): Promise<Metadata> => ((await signedInAsFounder()) ? { robots: { index: false, follow: false } } : {}); // the "not found" page is kept out of search anyway

/** Only the person who writes the blog. Anyone else, signed in or not, gets the page for an address that doesn't exist. Each page checks again, because a layout isn't drawn anew on every visit. */
export default async function WriterLayout({ children }: { children: React.ReactNode }) {
  if (!(await signedInAsFounder())) notFound();
  return children;
}
