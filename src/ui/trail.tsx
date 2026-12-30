const STEPS = ["Sign in", "Goals", "Content", "Your website", "Check", "Channels"];
/** Where someone is in setup. On a phone only the current step shows. */
export const Trail = ({ at }: { at: number }) => <ol className="trail" aria-label="Setup steps">{STEPS.map((s, i) => <li key={s} className={i + 1 < at ? "done" : undefined} aria-current={i + 1 === at ? "step" : undefined}><span aria-hidden>{i + 1 < at ? "✓" : i + 1}</span>{s}</li>)}</ol>;
