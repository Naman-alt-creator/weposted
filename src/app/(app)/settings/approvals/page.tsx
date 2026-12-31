import { assertApprovals } from "@/core/plans";
import { load, viewer } from "@/server/page";
import { ApprovalLinks } from "@/ui/approval-links";
import type { ApprovalLink, Workspace } from "@/ui/types";

export const metadata = { title: "Approval links" };

export default async function Page() {
  const { caller } = await viewer();
  const [links, workspace, included] = await Promise.all([load<ApprovalLink[]>("approvals.list"), load<Workspace>("workspace.get"), assertApprovals(caller.workspaceId!).then(() => true, () => false)]);
  return <><h2 className="big">Approval links</h2><ApprovalLinks links={links} included={included} timezone={workspace.timezone} /></>;
}
