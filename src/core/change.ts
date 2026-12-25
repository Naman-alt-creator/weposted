/** Up or down in percent, once the number before is large enough for a percentage to mean something. */
export const changeOf = (now: number | null, before: number | null | undefined) => (now === null || !before || before < 20 ? null : Math.round((now / before - 1) * 100));
