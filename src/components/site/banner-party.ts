// The party at the Bot Forge banner drop: two poppers by the ends of the rods blast confetti, and flower
// petals (marigold, rose and jasmine, as at an inauguration) rain down over the banner. One canvas laid over
// the page for a few seconds, then removed. No dependencies. Particles live in page coordinates, so they stay
// in place if the visitor scrolls while they fall.

type Bit = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  spin: number;
  w: number;
  h: number;
  color: string;
  kind: "paper" | "dot" | "petal";
  phase: number;
  /** seconds before it appears, so the petals keep coming for a while */
  wait: number;
};

const CONFETTI = ["#6c4cf0", "#c9b8ff", "#2b10ff", "#ffd23f", "#ff6fb5", "#ffffff", "#5ad1ff"];
const PETALS = ["#ff9f1c", "#ffb703", "#ffbf00", "#ff4d6d", "#ff8fab", "#fff5e6"];

const pick = <T>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)]!;
const range = (a: number, b: number) => a + Math.random() * (b - a);

/** Starts the party at `el`, the banner or the row of banners. Returns a function that stops it early. */
export function celebrate(el: HTMLElement): () => void {
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  Object.assign(canvas.style, {
    position: "fixed",
    inset: "0",
    width: "100%",
    height: "100%",
    pointerEvents: "none",
    zIndex: "45",
  });
  document.body.appendChild(canvas);
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    canvas.remove();
    return () => undefined;
  }
  let dpr = 1;
  const size = () => {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(window.innerWidth * dpr);
    canvas.height = Math.round(window.innerHeight * dpr);
  };
  size();
  window.addEventListener("resize", size);

  const r = el.getBoundingClientRect();
  const sx = window.scrollX;
  const sy = window.scrollY;
  const rodY = r.top + sy + 24;
  const small = window.innerWidth < 640;
  // A wide row of banners gets a bigger party than one banner.
  const more = Math.min(2, Math.max(1, r.width / 320));
  const bits: Bit[] = [];

  // Two poppers, one at each end of the rods, aimed up and in towards the banners. Kept on screen.
  for (const side of [-1, 1]) {
    const edge = side < 0 ? r.left - 18 : r.right + 18;
    const ox = sx + Math.min(window.innerWidth - 8, Math.max(8, edge));
    const oy = rodY + 30;
    const n = Math.round((small ? 70 : 110) * more);
    for (let i = 0; i < n; i++) {
      const angle = (-90 + side * -range(12, 48)) * (Math.PI / 180);
      const speed = range(420, small ? 780 : 980);
      const paper = Math.random() < 0.78;
      bits.push({
        x: ox,
        y: oy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        rot: range(0, Math.PI * 2),
        spin: range(-12, 12),
        w: paper ? range(6, 11) : range(4, 6),
        h: paper ? range(9, 16) : 0,
        color: pick(CONFETTI),
        kind: paper ? "paper" : "dot",
        phase: range(0, Math.PI * 2),
        wait: side < 0 ? 0 : 0.08,
      });
    }
  }
  // Flower petals, falling from above the rod across a little more than the banner's width.
  const petals = Math.round((small ? 45 : 80) * more);
  for (let i = 0; i < petals; i++) {
    bits.push({
      x: r.left + sx + range(-0.4, 1.4) * r.width,
      y: rodY - range(40, 260),
      vx: range(-20, 20),
      vy: range(40, 90),
      rot: range(0, Math.PI * 2),
      spin: range(-2.5, 2.5),
      w: range(7, 12),
      h: range(11, 17),
      color: pick(PETALS),
      kind: "petal",
      phase: range(0, Math.PI * 2),
      wait: range(0, 2.2),
    });
  }

  let last = performance.now();
  let age = 0;
  let frame = 0;
  const stop = () => {
    cancelAnimationFrame(frame);
    window.removeEventListener("resize", size);
    canvas.remove();
  };
  const step = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    age += dt;
    const top = window.scrollY;
    const left = window.scrollX;
    const bottom = top + window.innerHeight;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    let alive = 0;
    for (const b of bits) {
      if (age < b.wait) {
        alive++;
        continue;
      }
      if (b.kind === "petal") {
        // Petals drift and sway on the air, never faster than a gentle fall.
        b.phase += dt * 2.2;
        b.vx += Math.sin(b.phase) * 30 * dt;
        b.vy = Math.min(b.vy + 40 * dt, 110);
      } else {
        // Confetti flies up fast, slows in the air, then flutters down.
        const drag = Math.pow(0.12, dt);
        b.vx *= drag;
        b.vy = Math.min(b.vy * drag + 820 * dt, 170);
        b.phase += dt * 9;
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.rot += b.spin * dt;
      if (b.y > bottom + 40 || age > 9) continue;
      alive++;
      const y = b.y - top;
      if (y < -60) continue;
      ctx.save();
      ctx.translate(b.x - left, y);
      ctx.rotate(b.rot);
      ctx.fillStyle = b.color;
      if (b.kind === "paper") {
        // A paper square tumbling in 3D: it narrows and widens as it turns.
        const w = b.w * Math.abs(Math.cos(b.phase));
        ctx.fillRect(-w / 2, -b.h / 2, w, b.h);
      } else if (b.kind === "dot") {
        ctx.beginPath();
        ctx.arc(0, 0, b.w / 2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // A petal: a soft teardrop, turning over as it falls.
        ctx.scale(0.55 + 0.45 * Math.abs(Math.cos(b.phase)), 1);
        ctx.beginPath();
        ctx.moveTo(0, -b.h / 2);
        ctx.bezierCurveTo(b.w / 2, -b.h / 4, b.w / 2, b.h / 3, 0, b.h / 2);
        ctx.bezierCurveTo(-b.w / 2, b.h / 3, -b.w / 2, -b.h / 4, 0, -b.h / 2);
        ctx.fill();
        ctx.strokeStyle = "rgb(0 0 0 / 0.12)";
        ctx.lineWidth = 0.8;
        ctx.stroke();
      }
      ctx.restore();
    }
    if (alive) frame = requestAnimationFrame(step);
    else stop();
  };
  frame = requestAnimationFrame(step);
  return stop;
}
