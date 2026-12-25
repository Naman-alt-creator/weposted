import type { Metadata } from "next";
import { WaitingIdea } from "@/ui/waiting-idea";
import { HomeView } from "../home";

export const metadata: Metadata = { title: "Home" };
/** Signed-in people start here. "/" is the public page for everyone (see next.config.ts). */
export default function Page() { return <><WaitingIdea /><HomeView /></>; }
