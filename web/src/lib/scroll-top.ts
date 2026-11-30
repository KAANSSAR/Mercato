/** A smooth, eased trip back to the top of the page: quicker for short distances, never
 *  longer than about a second, instant for people who asked for reduced motion. */
export function scrollToTop() {
  const from = window.scrollY;
  if (from <= 0) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { window.scrollTo(0, 0); return; }
  const duration = Math.min(1000, 350 + from / 6);
  const start = performance.now();
  const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
  // the reader taking over (wheel, touch, keys) stops the trip
  let stopped = false;
  const stop = () => { stopped = true; };
  const events = ["wheel", "touchstart", "keydown"] as const;
  events.forEach((e) => window.addEventListener(e, stop, { once: true, passive: true }));
  const step = (now: number) => {
    if (stopped) return;
    const t = Math.min(1, (now - start) / duration);
    window.scrollTo(0, from * (1 - ease(t)));
    if (t < 1) requestAnimationFrame(step);
    else events.forEach((e) => window.removeEventListener(e, stop));
  };
  requestAnimationFrame(step);
}
