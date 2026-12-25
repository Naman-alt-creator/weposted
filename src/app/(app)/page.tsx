import type { Metadata } from "next";
import { WaitingIdea } from "@/ui/waiting-idea";
import { HomeView } from "./home";

export const metadata: Metadata = { title: "Home" };
/** Signed-in people start here. Signed-out people get the public page (see next.config.ts). */
export default function Page() { return <><WaitingIdea /><HomeView /></>; }
