const LOOK: Record<string, [string, string, string]> = {
  draft: ["●", "Draft", "muted"], scheduled: ["●", "Scheduled", "acc"], publishing: ["●", "Publishing", "acc"], published: ["●", "Published", "ok"], needs_action: ["◐", "Needs you", "warn"], failed: ["●", "Failed", "err"],
};
/** Where a version stands. The word always comes with the colour. */
export function State({ status, children }: { status: string; children?: React.ReactNode }) {
  const [mark, word, tone] = LOOK[status] ?? LOOK.draft;
  return <span className={`${tone} state`}><span aria-hidden>{mark}</span> {children ?? word}</span>;
}
