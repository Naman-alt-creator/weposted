export const tone = (share: number, [good, fair] = [0.9, 0.7]) => (share >= good ? "good" : share >= fair ? "fair" : "poor");
/** A share of a whole, as a circle with the number in it. */
export function Ring({ value, of = 100, label, small, levels }: { value: number; of?: number; /** Leave it out when the words beside it say the same. */ label?: string; small?: boolean; /** From where it counts as good, and as fair. */ levels?: [number, number] }) {
  const share = of ? value / of : 0;
  return (
    <span className={`ring${small ? " small" : ""}`} data-tone={tone(share, levels)} {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}>
      <svg viewBox="0 0 100 100" aria-hidden><circle cx="50" cy="50" r="45" pathLength="100" /><circle className="on" cx="50" cy="50" r="45" pathLength="100" strokeDasharray={`${share * 100} 100`} visibility={share ? undefined : "hidden"} /></svg>
      <b className="num" aria-hidden>{of === 100 ? value : `${value}/${of}`}</b>
    </span>
  );
}
/** From where a share of AI answers counts as good, and as fair. */
export const AI_LEVELS: [number, number] = [0.6, 0.3];
