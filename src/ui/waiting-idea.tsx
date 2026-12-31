"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { hasIdea, hasLink } from "./idea";

/** Someone typed on the front page before coming here. An idea opens as a new post, a link starts the analysis there. */
export function WaitingIdea() {
  const router = useRouter();
  useEffect(() => { if (hasIdea()) router.push("/compose"); else if (hasLink()) router.push("/strategy"); }, [router]);
  return null;
}
