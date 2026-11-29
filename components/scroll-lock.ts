/**
 * Freeze the page behind a dialog or bottom sheet. `overflow: hidden` on <body> isn't enough on iOS Safari
 * (touch scrolling still moves the page), so the body is pinned with `position: fixed` at the current scroll
 * offset and put back where it was on unlock. Nested locks are counted, so two dialogs don't fight.
 */
let locks = 0;
let saved: { scrollY: number; style: string } | null = null;

export function lockPageScroll(): () => void {
  if (locks++ === 0) {
    const body = document.body;
    saved = { scrollY: window.scrollY, style: body.getAttribute("style") ?? "" };
    body.style.position = "fixed";
    body.style.top = `-${saved.scrollY}px`;
    body.style.left = "0";
    body.style.right = "0";
    body.style.width = "100%";
    body.style.overflow = "hidden";
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--locks === 0 && saved) {
      const { scrollY, style } = saved;
      document.body.setAttribute("style", style);
      window.scrollTo(0, scrollY);
      saved = null;
    }
  };
}
