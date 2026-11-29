// Mercato's mark: an M drawn as a price line. The left peak sits lower than the right, so
// the M reads as a value climbing to a high, with a dot on the high point.
export const MARK_PATH = "M12 50 V25 L31 42 L50 15 V50";

export function LogoMark({ size = 28, className = "", tile = false }:
    { size?: number; className?: string; tile?: boolean }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className={className} aria-hidden>
      {tile && <rect width="64" height="64" rx="14" fill="var(--panel)" />}
      <path d={MARK_PATH} fill="none" stroke="var(--accent)" strokeWidth="7"
        strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="50" cy="15" r="5.5" fill="var(--text)" />
    </svg>
  );
}

// The loader and the intro share one move: four candles jostle, then swing together into
// the M. Each candle is one line of the M, animated end to end (x1 y1 x2 y2).
type Seg = [[number, number], [number, number]];
const M_SEGS: Seg[] = [[[12, 50], [12, 25]], [[12, 25], [31, 42]], [[50, 15], [31, 42]], [[50, 50], [50, 15]]];
const BAR_X = [18, 27, 36, 45];
const bars = (h: number[]): Seg[] => BAR_X.map((x, i) => [[x, 50], [x, 50 - h[i]]]);
const JOSTLE = [bars([14, 24, 10, 30]), bars([26, 12, 22, 18]), bars([10, 30, 16, 26])];

/** The candles-to-M mark. `states` and `times` set the sequence; `dur` in seconds;
 * `repeat` false plays it once and holds the last state. */
export function CandleMark({ size, states, times, dur, repeat = true }:
    { size: number; states: Seg[][]; times: number[]; dur: number; repeat?: boolean }) {
  const splines = times.slice(1).map(() => "0.7 0 0.2 1").join(";");
  return (
    <svg viewBox="4 6 56 52" width={size} height={size * 52 / 56} aria-hidden style={{ overflow: "visible" }}>
      {M_SEGS.map((_, i) => (
        <line key={i} stroke="var(--accent)" strokeWidth="7" strokeLinecap="round"
          x1={states[0][i][0][0]} y1={states[0][i][0][1]} x2={states[0][i][1][0]} y2={states[0][i][1][1]}>
          {(["x1", "y1", "x2", "y2"] as const).map((a, j) => (
            <animate key={a} attributeName={a} values={states.map((st) => st[i][j >> 1][j & 1]).join(";")}
              keyTimes={times.join(";")} calcMode="spline" keySplines={splines} dur={`${dur}s`}
              repeatCount={repeat ? "indefinite" : "1"} fill="freeze" />
          ))}
        </line>
      ))}
    </svg>
  );
}

/** The loading state for any page waiting on data, in the middle of the screen: the
 * candles jostle, swing together into the M, hold, and break apart again. */
export function Loader({ label = "Loading" }: { label?: string }) {
  return (
    <div role="status" aria-live="polite"
      className="loading flex min-h-[calc(100svh-4rem)] flex-col items-center justify-center gap-6">
      <CandleMark size={84} dur={3.2} times={[0, 0.15, 0.3, 0.45, 0.8, 1]}
        states={[JOSTLE[0], JOSTLE[1], JOSTLE[2], M_SEGS, M_SEGS, JOSTLE[0]]} />
      <p className="label text-muted">{label}<span className="loader-dots" /></p>
    </div>
  );
}

/** The intro's one-off run: jostle, into the M, hold, back to candles. */
export function IntroMark() {
  return (
    <CandleMark size={110} dur={1.7} repeat={false} times={[0, 0.15, 0.3, 0.5, 0.88, 1]}
      states={[JOSTLE[0], JOSTLE[1], JOSTLE[2], M_SEGS, M_SEGS, JOSTLE[0]]} />
  );
}
