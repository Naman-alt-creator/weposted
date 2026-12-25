import { Window } from "@/ui/window";
import { HomeView } from "../home";

/** Someone opened a post by its address, so there is no page to put its window over. Home stands in. */
export default function Layout({ children }: { children: React.ReactNode }) { return <><HomeView /><Window direct>{children}</Window></>; }
