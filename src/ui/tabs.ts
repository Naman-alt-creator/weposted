import type { KeyboardEvent } from "react";

/** For a list of tabs: the arrow keys, Home and End move between them, as people using a keyboard expect. Only the open tab takes a Tab stop. */
export const arrows = (e: KeyboardEvent<HTMLElement>) => {
  const tabs = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')], at = tabs.indexOf(document.activeElement as HTMLElement);
  const to = { ArrowRight: at + 1, ArrowDown: at + 1, ArrowLeft: at - 1, ArrowUp: at - 1, Home: 0, End: tabs.length - 1 }[e.key];
  if (to === undefined || at < 0) return;
  const next = tabs[(to + tabs.length) % tabs.length];
  e.preventDefault(); next.focus(); next.click();
};
