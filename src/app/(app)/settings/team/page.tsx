import { load, viewer } from "@/server/page";
import { ClientLinks, TeamList } from "@/ui/team";
import type { ApprovalLink, Team, Workspace } from "@/ui/types";

export const metadata = { title: "Team and clients" };

export default async function Page() {
  await viewer();
  const [team, links, workspace] = await Promise.all([load<Team>("team.list"), load<ApprovalLink[]>("approvals.list"), load<Workspace>("workspace.get")]);
  return <><h2 className="big">Team and clients</h2><TeamList team={team} brand={workspace.name} timezone={workspace.timezone} /><ClientLinks links={links} included={team.included} timezone={workspace.timezone} /></>;
}
