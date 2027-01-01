import { redirect } from "next/navigation";
import { approvalLinksOn } from "@/core/plans";
import { load } from "@/server/page";
import { ApprovalLinks } from "@/ui/approval-links";
import type { ApprovalLink, Workspace } from "@/ui/types";

export const metadata = { title: "Approval links" };

export default async function Page() {
  if (!approvalLinksOn()) redirect("/settings");
  const [links, workspace] = await Promise.all([load<ApprovalLink[]>("approvals.list"), load<Workspace>("workspace.get")]);
  return <><h2 className="big">Approval links</h2><ApprovalLinks links={links} timezone={workspace.timezone} /></>;
}
