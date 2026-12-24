import type { Metadata, Viewport } from "next";
import { EB_Garamond, Inter } from "next/font/google";
import { Toaster } from "@/ui/feedback";
import "./globals.css";

const inter = Inter({ subsets: ["latin", "latin-ext"], variable: "--font-inter" });
const garamond = EB_Garamond({ subsets: ["latin", "latin-ext"], variable: "--font-garamond" });

export const metadata: Metadata = { title: { default: "WePosted", template: "%s | WePosted" }, description: "Create once. Adapt intelligently. Publish everywhere." };
export const viewport: Viewport = { themeColor: "#f7f7f4", colorScheme: "only light" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en" className={`${inter.variable} ${garamond.variable}`}><body><Toaster>{children}</Toaster></body></html>;
}
