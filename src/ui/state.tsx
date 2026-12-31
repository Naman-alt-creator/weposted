const LOOK: Record<string, [string, string, string]> = {
  draft: ["●", "Draft", "draft"], scheduled: ["●", "Coming up", "scheduled"], publishing: ["●", "Publishing", "scheduled"], published: ["●", "Published", "live"], needs_action: ["◐", "Needs you", "review"], failed: ["●", "Did not go out", "failed"],
};
/** Where a version stands. The word always comes with the colour. */
export function State({ status, children }: { status: string; children?: React.ReactNode }) {
  const [mark, word, tone] = LOOK[status] ?? LOOK.draft;
  return <span className="state" data-is={tone}><span aria-hidden>{mark}</span> {children ?? word}</span>;
}
