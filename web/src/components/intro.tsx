import { IntroDone } from "./intro-done";
import { IntroMark } from "./logo";

// The home page's opening, once per visit (after charlesleclerc.com): a dark screen, the
// candles snap into the M and break apart, a lime line flashes across the middle, then the
// screen opens in columns from the middle line, alternating (one opens upward first, the
// next downward first), the columns nearest the centre first. It plays only when the home
// page is the page the browser loads: INTRO_SCRIPT, inline in the root layout's <head> so
// it runs only on that first parse (never during in-site navigation), marks <html> with
// intro-play, and the overlay shows only under that mark. IntroDone takes the mark off when
// it ends, so coming back to the home page later never replays it.

const COLS = 12;
const START = 1.75; // seconds, when the first column opens

export function Intro() {
  const mid = (COLS - 1) / 2;
  return (
    <>
      <div className="intro" aria-hidden>
        <div className="intro-cols">
          {Array.from({ length: COLS }, (_, i) => {
            const at = START + Math.abs(i - mid) * 0.07 + ((i * 37) % 5) * 0.012;
            const [up, down] = i % 2 === 0 ? [at, at + 0.16] : [at + 0.16, at];
            return <div key={i} className="intro-col"
              style={{ ["--up" as string]: `${up.toFixed(3)}s`, ["--down" as string]: `${down.toFixed(3)}s` }} />;
          })}
        </div>
        <div className="intro-flash" />
        <div className="intro-mark"><IntroMark /></div>
      </div>
      <IntroDone />
    </>
  );
}

/** Runs once in <head> on a real page load: marks <html> for the intro on the home page,
 *  once per visit. Lives in the root layout because React won't run a <script> it renders
 *  on the client, and warns about one inside a page. */
export const INTRO_SCRIPT =
  "try{if(location.pathname==='/'&&!sessionStorage.getItem('mercato-intro')){sessionStorage.setItem('mercato-intro','1');document.documentElement.classList.add('intro-play')}}catch(e){}";
