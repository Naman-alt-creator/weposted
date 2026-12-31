export const tone = (share: number, [good, fair] = [0.9, 0.7]) => (share >= good ? "good" : share >= fair ? "fair" : "poor");
/** From where a share of AI answers counts as good, and as fair. */
export const AI_LEVELS: [number, number] = [0.6, 0.3];
/** A share of a whole: the number, and a row of ticks filled up to it. */
export function Score({ value, of = 100, label, big, bare, levels }: { value: number; of?: number; /** Leave it out when the words beside it say the same. */ label?: string; /** The one number a page is about. */ big?: boolean; /** Only the ticks. */ bare?: boolean; /** From where it counts as good, and as fair. */ levels?: [number, number] }) {
  const share = of ? value / of : 0;
  // Whole ticks only, and never full or empty when it isn't. Their widths are in globals.css.
  const [ticks, each, width] = big ? [40, 8, 315] : [16, 5, 77];
  const on = share >= 1 ? ticks : share <= 0 ? 0 : Math.min(ticks - 1, Math.max(1, Math.round(share * ticks)));
  return (
    <span className={`score${big ? " big" : ""}`} data-tone={tone(share, levels)} {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}>
      {!bare && <b className="num" aria-hidden>{value}{big && <small> of {of}</small>}</b>}
      <i className="ticks" style={{ "--share": `${on === ticks ? 100 : ((on * each) / width) * 100}%` } as React.CSSProperties} aria-hidden />
    </span>
  );
}
