import { redirect } from "next/navigation";
/** Signed-in people start where the work is. Signed-out people get the public page (see next.config.ts). */
export default function Home() { redirect("/compose"); }
