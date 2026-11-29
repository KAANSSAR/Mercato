import { IntroMark } from "./logo";

// The home page's opening, once per visit (after charlesleclerc.com): a dark screen, the
// candles snap into the M and break apart, a lime line flashes across the middle, then the
// screen opens in columns from the middle line, alternating (one opens upward first, the
// next downward first), the columns nearest the centre first. Pure CSS once rendered; an
// inline script hides it for the rest of the visit, and it's skipped for reduced motion.

const COLS = 12;
const START = 1.75; // seconds, when the first column opens

export function Intro() {
  const mid = (COLS - 1) / 2;
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html:
        "try{if(sessionStorage.getItem('mercato-intro'))document.documentElement.classList.add('intro-seen');else{sessionStorage.setItem('mercato-intro','1');document.documentElement.classList.add('intro-play')}}catch(e){}" }} />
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
    </>
  );
}
