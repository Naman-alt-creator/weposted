import { Window } from "@/ui/window";

/** The post window over the page someone was on. Opening its address directly shows it over Home instead (see ../../compose). */
export default function Layout({ children }: { children: React.ReactNode }) { return <Window>{children}</Window>; }
