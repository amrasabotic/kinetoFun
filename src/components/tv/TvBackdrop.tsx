import type { CSSProperties } from "react";

/** Soft colour clouds that drift behind the screen, in the brand palette. */
const CLOUDS: { color: string; style: CSSProperties }[] = [
  { color: "rgba(127, 211, 245, 0.55)", style: { top: "-38vmax", left: "-22vmax", "--drift": "46s", "--dx": "10vw", "--dy": "8vh" } as CSSProperties },
  { color: "rgba(255, 186, 214, 0.45)", style: { top: "-34vmax", right: "-26vmax", "--drift": "52s", "--dx": "-9vw", "--dy": "10vh" } as CSSProperties },
  { color: "rgba(184, 240, 207, 0.5)", style: { bottom: "-44vmax", left: "-18vmax", "--drift": "58s", "--dx": "12vw", "--dy": "-6vh" } as CSSProperties },
  { color: "rgba(255, 217, 138, 0.45)", style: { bottom: "-46vmax", right: "-24vmax", "--drift": "40s", "--dx": "-8vw", "--dy": "-9vh" } as CSSProperties },
];

/**
 * Each wave repeats every 1440 units of its 2880-unit width, so sliding the
 * ribbon by half its width loops without a seam.
 */
function wave(mid: number, amp: number) {
  const hi = mid - amp;
  const lo = mid + amp;
  return `M0 ${mid} C240 ${hi} 480 ${hi} 720 ${mid} S1200 ${lo} 1440 ${mid} S1920 ${hi} 2160 ${mid} S2640 ${lo} 2880 ${mid} V400 H0 Z`;
}

const RIBBONS = [
  { d: wave(150, 70), fill: "tv-ribbon-sky", height: "46vh", flow: "70s" },
  { d: wave(200, 55), fill: "tv-ribbon-white", height: "38vh", flow: "48s" },
  { d: wave(250, 40), fill: "tv-ribbon-pink", height: "30vh", flow: "90s" },
];

/** Light specks rising slowly; fixed values so the server and browser render the same markup. */
const MOTES = [
  [6, 10, 0, 28], [14, 6, 9, 22], [22, 14, 4, 31], [31, 8, 15, 25], [39, 12, 7, 34],
  [47, 6, 19, 24], [55, 10, 2, 29], [63, 16, 12, 36], [71, 7, 6, 23], [79, 11, 17, 30],
  [87, 9, 3, 27], [94, 13, 11, 33],
];

/**
 * The moving backdrop of the TV screens and the phone join page. Purely
 * decorative: hidden from assistive technology and never a hand target.
 */
export function TvBackdrop() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      {CLOUDS.map((c, i) => (
        <div
          key={i}
          className="tv-cloud"
          style={{ ...c.style, background: `radial-gradient(circle, ${c.color} 0%, transparent 65%)` }}
        />
      ))}

      <svg width="0" height="0" className="absolute">
        <defs>
          <linearGradient id="tv-ribbon-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#7fd3f5" stopOpacity="0.45" />
            <stop offset="1" stopColor="#7fd3f5" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="tv-ribbon-white" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.85" />
            <stop offset="1" stopColor="#ffffff" stopOpacity="0.1" />
          </linearGradient>
          <linearGradient id="tv-ribbon-pink" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffbad6" stopOpacity="0.4" />
            <stop offset="1" stopColor="#ffbad6" stopOpacity="0" />
          </linearGradient>
        </defs>
      </svg>
      {RIBBONS.map((r) => (
        <svg
          key={r.fill}
          viewBox="0 0 2880 400"
          preserveAspectRatio="none"
          className="tv-ribbon bottom-0"
          style={{ height: r.height, "--flow": r.flow } as CSSProperties}
        >
          <path d={r.d} fill={`url(#${r.fill})`} />
        </svg>
      ))}

      {MOTES.map(([left, size, delay, rise]) => (
        <span
          key={left}
          className="tv-mote"
          style={{
            left: `${left}%`,
            width: size,
            height: size,
            "--delay": `${-delay}s`,
            "--rise": `${rise}s`,
            "--sway": `${left % 2 ? 3 : -3}vw`,
          } as CSSProperties}
        />
      ))}
    </div>
  );
}
