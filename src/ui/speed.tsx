"use client";
import { SpeedInsights } from "@vercel/speed-insights/next";

/** Page speed, measured by Vercel. Only the bare address is sent: what follows ? or # can hold someone's idea or link. */
export const Speed = () => <SpeedInsights beforeSend={(e) => ({ ...e, url: e.url.split(/[?#]/)[0] })} />;
