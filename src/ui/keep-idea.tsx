"use client";
import { useEffect } from "react";
import { keepIdea } from "./idea";

export function KeepIdea() {
  useEffect(keepIdea, []);
  return null;
}
