"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { hasIdea } from "./idea";

/** Someone typed an idea on the front page before signing in. Open it as a new post. */
export function WaitingIdea() {
  const router = useRouter();
  useEffect(() => { if (hasIdea()) router.push("/compose"); }, [router]);
  return null;
}
