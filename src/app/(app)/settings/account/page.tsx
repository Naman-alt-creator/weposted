import { billingOn } from "@/core/plans";
import { load, viewer } from "@/server/page";
import { CopyOfBrand, DeleteAccount } from "@/ui/preferences";
import type { Workspace } from "@/ui/types";

export const metadata = { title: "Your account" };

export default async function AccountPage() {
  const [{ user }, workspace] = await Promise.all([viewer(), load<Workspace>("workspace.get")]);
  return (
    <>
      <h2 className="big">Your account</h2>
      <p className="muted">Signed in as {user.name ? `${user.name}, ${user.email}` : user.email}. Sign out from your name in the sidebar.</p>
      <CopyOfBrand name={workspace.name} />
      <DeleteAccount email={user.email} paid={billingOn()} />
    </>
  );
}
