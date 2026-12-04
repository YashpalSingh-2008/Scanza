import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { MouseEvent } from "react";
import { Outlet, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import "./Auth.css";

export const reduced = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

type Phase = "idle" | "in" | "hold" | "out";
type Ctx = { go: (to: string, e?: MouseEvent<Element>) => void; holding: boolean };

const AuthCtx = createContext<Ctx>({ go: () => undefined, holding: false });
export const useAuth = () => useContext(AuthCtx);

/*
  useSequence(times): drives a scene's timeline.
  Returns [p, skip, skipped] where p is how many steps have fired (0..times.length).
  The timeline waits while the page-transition iris is still covering the screen,
  and jumps straight to the end for people who prefer reduced motion.
*/
export function useSequence(times: number[]) {
  const { holding } = useAuth();
  const [p, setP] = useState(() => (reduced() ? times.length : 0));
  const [skipped, setSkipped] = useState(false);
  useEffect(() => {
    if (holding) return; // a freshly mounted scene already starts at step 0
    if (reduced()) { setP(times.length); return; }
    const ids = times.map((t, i) => window.setTimeout(() => setP(i + 1), t));
    return () => ids.forEach((id) => window.clearTimeout(id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [holding]);
  const skip = () => { setSkipped(true); setP(times.length); };
  return [p, skip, skipped] as const;
}

/*
  The Login <-> Sign Up transition: an "iris" in the brand's deep green opens from the
  button you clicked and covers the screen, the route changes underneath, then the iris
  closes on the centre of the screen and the new scene starts its own entrance.
*/
export default function AuthLayout() {
  const navigate = useNavigate();
  const [phase, setPhase] = useState<Phase>("idle");
  const [label, setLabel] = useState("");
  const pt = useRef({ x: 0, y: 0, to: "/" });

  const go = useCallback((to: string, e?: MouseEvent<Element>) => {
    if (reduced()) { navigate(to); return; }
    const r = e?.currentTarget.getBoundingClientRect();
    pt.current = {
      x: r ? r.left + r.width / 2 : window.innerWidth / 2,
      y: r ? r.top + r.height / 2 : window.innerHeight / 2,
      to,
    };
    setLabel(to === "/signup" ? "Setting your table" : "Welcome back");
    setPhase("in");
  }, [navigate]);

  const onDone = () => {
    if (phase === "in") {
      navigate(pt.current.to);
      setPhase("hold");
      window.setTimeout(() => setPhase("out"), 380);
    } else if (phase === "out") {
      setPhase("idle");
    }
  };

  const holding = phase === "in" || phase === "hold";
  const { x, y } = pt.current;
  const R = Math.hypot(window.innerWidth, window.innerHeight) + 40;
  const open = `circle(${R}px at ${x}px ${y}px)`;
  const closed = `circle(0px at ${window.innerWidth / 2}px ${window.innerHeight / 2}px)`;

  return (
    <AuthCtx.Provider value={{ go, holding }}>
      <div className="au"><Outlet /></div>
      {phase !== "idle" && (
        <motion.div
          className="au-wipe"
          initial={{ clipPath: `circle(0px at ${x}px ${y}px)` }}
          animate={{ clipPath: phase === "out" ? closed : open }}
          transition={{ duration: 0.75, ease: [0.7, 0, 0.2, 1] }}
          onAnimationComplete={onDone}
          aria-hidden="true"
        >
          <div className="au-wipe-in"><span className="au-wipe-mark" /><p>{label}</p></div>
        </motion.div>
      )}
    </AuthCtx.Provider>
  );
}