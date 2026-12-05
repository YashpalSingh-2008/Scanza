import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Line, RoundedBox } from "@react-three/drei";
import { ThreePillLabel } from "./ThreePillLabel";
import { AnimatePresence, motion, useMotionValue, useSpring, useTransform } from "framer-motion";
import * as THREE from "three";
import {
  ArrowRight, Armchair, BarChart3, Bell, BookOpen, ChefHat, CreditCard, Pause, Play,
  QrCode, RotateCcw, ShoppingBag, Smartphone, UtensilsCrossed,
} from "lucide-react";
import { Link } from "react-router-dom";
import { buildTableQrPath } from "../services/qrService";
import "./Platform.css";

/* ---------- data ---------- */
const STAGES = [
  { id: "Scan", icon: QrCode, t: "The guest scans the table code", d: "Every table has its own QR code. One scan opens the menu in the browser and ties everything that follows to that exact table.", ev: "Table 6 opened the menu" },
  { id: "Browse", icon: Smartphone, t: "The menu opens on their phone", d: "No app to install. Guests browse photos, prices and options that always match what the kitchen can actually make.", ev: "3 dishes added to the cart" },
  { id: "Order", icon: ShoppingBag, t: "They place the order themselves", d: "The order is sent with the table number attached. No flagging down a waiter, no order taken twice.", ev: "Order #2041 placed" },
  { id: "Kitchen", icon: ChefHat, t: "The kitchen sees it instantly", d: "A ticket lands on the kitchen display the second the order is sent, sorted by what needs to cook first.", ev: "Ticket on the kitchen display" },
  { id: "Serve", icon: UtensilsCrossed, t: "Staff are told when it is ready", d: "The waiter who owns the table gets an alert, so food leaves the pass while it is still hot.", ev: "Waiter alerted for table 6" },
  { id: "Pay", icon: CreditCard, t: "The bill closes at the table", d: "Guests split and pay from their phone. Every payment is matched to its order automatically.", ev: "Bill paid, table cleared" },
];
const N = STAGES.length;

const FEATS = [
  { id: "menu", icon: BookOpen, t: "Live digital menu", d: "Change a price or mark a dish sold out once. Every table sees it instantly." },
  { id: "tables", icon: Armchair, t: "Table-aware ordering", d: "Each order knows its table, so nothing gets lost between guest and kitchen." },
  { id: "kitchen", icon: ChefHat, t: "Kitchen display", d: "Tickets arrive in real time and move from new to cooking to ready." },
  { id: "pay", icon: CreditCard, t: "Billing and payments", d: "Split bills, settle at the table and reconcile every order." },
  { id: "team", icon: Bell, t: "Staff coordination", d: "Waiters see alerts for their own tables, so service never waits on a shout across the room." },
  { id: "insights", icon: BarChart3, t: "Insights", d: "See busy hours, best sellers and preparation times without a spreadsheet." },
];

const LOG: [string, string][] = [
  ["0:00", "Guest scans the QR code at table 6"],
  ["0:25", "Order #2041 placed: paneer tikka, butter naan"],
  ["0:26", "Ticket appears on the kitchen display"],
  ["0:31", "Chef starts cooking"],
  ["9:10", "Marked ready, waiter alerted"],
  ["9:40", "Served to table 6"],
];

const BARS = [38, 52, 44, 66, 58, 74, 62, 86, 70, 92, 80, 98];

/* ---------- hooks ---------- */
function useInView<T extends HTMLElement>(margin = "0px") {
  const ref = useRef<T>(null);
  const [vis, setVis] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVis(e.isIntersecting), { rootMargin: margin });
    io.observe(el);
    return () => io.disconnect();
  }, [margin]);
  return [ref, vis] as const;
}

/* ---------- 3D workflow ---------- */
const SPOS = STAGES.map((_, i) => new THREE.Vector3((i - 2.5) * 2.7, 0, Math.sin(i * 1.3) * 0.5));
const TPATH = new THREE.CatmullRomCurve3(SPOS.map((p) => new THREE.Vector3(p.x, 0.14, p.z + 1.45)));
const TPTS = TPATH.getPoints(90);
const TMP = new THREE.Vector3();
const C_ON = new THREE.Color("#EF8478");
const C_OFF = new THREE.Color("#FFFFFF");
const IV = "#FFFFFF", SG = "#435755", DP = "#006159";
const QR: [number, number][] = [];
for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) {
  if ((r * 5 + c) * 7 % 3 === 0 || (r % 4 === 0 && c % 4 === 0)) QR.push([(c - 2) * 0.095, (2 - r) * 0.095]);
}

function M({ c, metal = 0.05 }: { c: string; metal?: number }) {
  return <meshStandardMaterial color={c} roughness={0.55} metalness={metal} />;
}

function Prop({ k }: { k: number }) {
  switch (k) {
    case 0: return (
      <group>
        <mesh position={[0, 0.5, 0]}><cylinderGeometry args={[0.75, 0.75, 0.07, 40]} /><M c={IV} /></mesh>
        <mesh position={[0, 0.25, 0]}><cylinderGeometry args={[0.07, 0.1, 0.5, 16]} /><M c={SG} /></mesh>
        <group position={[0, 0.82, 0.1]} rotation={[-0.35, 0, 0]}>
          <mesh><boxGeometry args={[0.56, 0.56, 0.04]} /><M c={IV} /></mesh>
          {QR.map(([x, y], j) => <mesh key={j} position={[x, y, 0.03]}><boxGeometry args={[0.07, 0.07, 0.02]} /><M c={DP} /></mesh>)}
        </group>
      </group>
    );
    case 1: return (
      <group position={[0, 0.72, 0]} rotation={[-0.15, 0.3, 0]}>
        <RoundedBox args={[0.6, 1.1, 0.09]} radius={0.07} smoothness={3}><M c={DP} /></RoundedBox>
        <mesh position={[0, 0, 0.05]}><planeGeometry args={[0.5, 0.98]} /><meshBasicMaterial color="#F8F8F3" /></mesh>
        {[0.3, 0.1, -0.1].map((y) => <mesh key={y} position={[0, y, 0.055]}><planeGeometry args={[0.4, 0.14]} /><meshBasicMaterial color="#D2DDD0" /></mesh>)}
        <mesh position={[0, -0.35, 0.055]}><planeGeometry args={[0.4, 0.12]} /><meshBasicMaterial color={SG} /></mesh>
      </group>
    );
    case 2: return (
      <group position={[0, 0.42, 0]}>
        <RoundedBox args={[0.9, 0.8, 0.55]} radius={0.08} smoothness={3}><M c={IV} /></RoundedBox>
        <mesh position={[0, 0.4, 0]}><torusGeometry args={[0.22, 0.035, 10, 28, Math.PI]} /><M c={SG} /></mesh>
        <mesh position={[0, 0.05, 0.28]}><boxGeometry args={[0.4, 0.12, 0.01]} /><M c={SG} /></mesh>
      </group>
    );
    case 3: return (
      <group>
        <mesh position={[0, 0.25, 0]}><boxGeometry args={[1.5, 0.5, 0.8]} /><M c={IV} /></mesh>
        <mesh position={[-0.35, 0.55, 0]}><cylinderGeometry args={[0.3, 0.27, 0.1, 24]} /><M c={DP} /></mesh>
        <mesh position={[0.05, 0.56, 0]}><boxGeometry args={[0.4, 0.04, 0.06]} /><M c={SG} /></mesh>
        <mesh position={[0.5, 0.62, 0.1]}><boxGeometry args={[0.32, 0.24, 0.02]} /><M c={SG} /></mesh>
        <mesh position={[0, 1.3, -0.15]} rotation={[0, Math.PI / 4, 0]}><cylinderGeometry args={[0.3, 0.65, 0.4, 4]} /><M c={SG} /></mesh>
      </group>
    );
    case 4: return (
      <group>
        <mesh position={[0, 0.1, 0]}><cylinderGeometry args={[0.6, 0.6, 0.06, 40]} /><M c={IV} /></mesh>
        <mesh position={[0, 0.13, 0]}><sphereGeometry args={[0.42, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2]} /><M c={SG} metal={0.4} /></mesh>
        <mesh position={[0, 0.58, 0]}><sphereGeometry args={[0.06, 12, 12]} /><M c={DP} /></mesh>
      </group>
    );
    default: return (
      <group>
        <group position={[0, 0.7, 0]} rotation={[-0.5, 0.3, 0]}>
          <RoundedBox args={[1, 0.64, 0.05]} radius={0.06} smoothness={3}><M c={DP} /></RoundedBox>
          <mesh position={[-0.3, 0.08, 0.03]}><boxGeometry args={[0.18, 0.14, 0.02]} /><M c={IV} /></mesh>
          <mesh position={[0, -0.18, 0.03]}><boxGeometry args={[0.8, 0.08, 0.02]} /><M c={SG} /></mesh>
        </group>
        <mesh position={[0, 0.12, 0.7]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.2, 0.035, 12, 40]} /><M c={SG} /></mesh>
      </group>
    );
  }
}

function Station({ i, active, onSelect }: { i: number; active: boolean; onSelect: (i: number) => void }) {
  const base = useRef<THREE.MeshStandardMaterial>(null);
  const grp = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    base.current?.color.lerp(active ? C_ON : C_OFF, 1 - Math.pow(0.001, dt));
    if (grp.current) grp.current.scale.setScalar(grp.current.scale.x + ((active ? 1.1 : 1) - grp.current.scale.x) * Math.min(1, dt * 6));
  });
  return (
    <group position={SPOS[i]}>
      <group
        ref={grp}
        onClick={(e) => { e.stopPropagation(); onSelect(i); }}
        onPointerOver={() => { document.body.style.cursor = "pointer"; }}
        onPointerOut={() => { document.body.style.cursor = "auto"; }}
      >
        <mesh position={[0, -0.02, 0]}>
          <cylinderGeometry args={[1.15, 1.2, 0.14, 48]} />
          <meshStandardMaterial ref={base} color="#FFFFFF" roughness={0.6} />
        </mesh>
        <group position={[0, 0.05, 0]}><Prop k={i} /></group>
      </group>
      <ThreePillLabel text={STAGES[i].id} active={active} position={[0, 1.95, 0]} />
    </group>
  );
}

function Scene({ active, onSelect }: { active: number; onSelect: (i: number) => void }) {
  const tok = useRef<THREE.Group>(null);
  const halo = useRef<THREE.Mesh>(null);
  const prog = useRef(0);
  const lookX = useRef(SPOS[0].x);
  const { size } = useThree();
  const far = size.width < 640 ? 4.5 : size.width < 1000 ? 1.6 : 0;
  useFrame((s, dt) => {
    const k = Math.min(1, dt * 2.6);
    prog.current += (active / (N - 1) - prog.current) * k;
    TPATH.getPointAt(Math.min(1, Math.max(0, prog.current)), TMP);
    tok.current?.position.copy(TMP);
    halo.current?.scale.setScalar(1 + 0.2 * Math.sin(s.clock.elapsedTime * 4));
    lookX.current += (SPOS[active].x - lookX.current) * k;
    const c = s.camera;
    c.position.x += (lookX.current + s.pointer.x * 0.8 - c.position.x) * Math.min(1, dt * 3);
    c.position.y += (3.7 + s.pointer.y * 0.4 - c.position.y) * Math.min(1, dt * 3);
    c.position.z += (8.4 + far - c.position.z) * Math.min(1, dt * 3);
    c.lookAt(lookX.current, 0.55, 0);
  });
  return (
    <>
      <hemisphereLight args={["#ffffff", "#e0e7e5", 1.1]} />
      <directionalLight position={[3, 7, 5]} intensity={1.25} />
      <mesh position={[0, -0.17, 0.2]}><boxGeometry args={[18, 0.1, 4.8]} /><meshStandardMaterial color="#EFF3F2" roughness={0.9} /></mesh>
      <Line points={TPTS} color="#006159" lineWidth={1} transparent opacity={0.45} dashed dashSize={0.18} gapSize={0.14} />
      {STAGES.map((_, i) => <Station key={i} i={i} active={active === i} onSelect={onSelect} />)}
      <group ref={tok}>
        <mesh><sphereGeometry args={[0.15, 20, 20]} /><meshStandardMaterial color="#006159" /></mesh>
        <mesh ref={halo}><sphereGeometry args={[0.3, 20, 20]} /><meshBasicMaterial color="#EF8478" transparent opacity={0.55} /></mesh>
      </group>
    </>
  );
}

function Workflow() {
  const [active, setActive] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [ref, vis] = useInView<HTMLDivElement>("100px");
  useEffect(() => {
    if (!playing || !vis) return;
    const id = setInterval(() => setActive((v) => (v + 1) % N), 4200);
    return () => clearInterval(id);
  }, [playing, vis, active]);
  const S = STAGES[active];
  const pick = (i: number) => { setActive(i); setPlaying(false); };
  return (
    <section className="pf-sec" id="workflow">
      <div className="pf-head">
        <h2>Walk an order through the restaurant</h2>
        <p>Click any station, or let it play. The order moves from the table to the kitchen and back to the bill.</p>
      </div>
      <div className="pf-wf" ref={ref}>
        <div className="pf-canvas">
          <Canvas dpr={[1, 1.5]} frameloop={vis ? "always" : "never"} camera={{ position: [SPOS[0].x, 3.7, 8.4], fov: 40 }} gl={{ antialias: true, powerPreference: "high-performance" }}>
            <Scene active={active} onSelect={pick} />
          </Canvas>
          <AnimatePresence mode="wait">
            <motion.div key={active} className="pf-info" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.3 }}>
              <span className="pf-ev"><i />{S.ev}</span>
              <h3>{S.t}</h3>
              <p>{S.d}</p>
            </motion.div>
          </AnimatePresence>
          <button className="pf-play" onClick={() => setPlaying(!playing)} aria-label={playing ? "Pause tour" : "Play tour"}>
            {playing ? <Pause size={15} /> : <Play size={15} />}
          </button>
        </div>
        <ol className="pf-steps">
          {STAGES.map((s, i) => (
            <li key={s.id}>
              <button className={i === active ? "on" : ""} onClick={() => pick(i)}>
                <s.icon size={16} /><span>{s.id}</span>
                {i === active && playing && <em key={active} className="pf-fill" />}
              </button>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/* ---------- hero ---------- */
function QRGrid() {
  return (
    <div className="pf-qr">
      {Array.from({ length: 49 }).map((_, i) => (
        <span key={i} className={(i * 7 + (i % 5)) % 3 === 0 || [0, 1, 7, 6, 5, 12, 42, 43, 35, 48, 47, 41].includes(i) ? "on" : ""} />
      ))}
      <i className="pf-scan" />
    </div>
  );
}

function Float({ children, d = 0, dur = 6 }: { children: ReactNode; d?: number; dur?: number }) {
  return <motion.div animate={{ y: [0, -9, 0] }} transition={{ repeat: Infinity, duration: dur, delay: d, ease: "easeInOut" }}>{children}</motion.div>;
}

function HeroVisual() {
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const sx = useSpring(mx, { stiffness: 70, damping: 18 });
  const sy = useSpring(my, { stiffness: 70, damping: 18 });
  const ry = useTransform(sx, [-0.5, 0.5], [-11, 11]);
  const rx = useTransform(sy, [-0.5, 0.5], [14, 3]);
  return (
    <div
      className="pf-hv"
      onMouseMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        mx.set((e.clientX - r.left) / r.width - 0.5);
        my.set((e.clientY - r.top) / r.height - 0.5);
      }}
      onMouseLeave={() => { mx.set(0); my.set(0); }}
    >
      <motion.div className="pf-hv3" style={{ rotateX: rx, rotateY: ry }}>
        <div className="pf-plate"><QRGrid /></div>
        <div className="pf-z pf-zphone">
          <div className="pf-phone">
            <div className="pf-ph-top"><b>Table 6</b><span>Menu</span></div>
            {[["Paneer tikka", "₹320"], ["Dal makhani", "₹280"], ["Butter naan", "₹60"]].map(([n, p], i) => (
              <div className="pf-ph-row" key={n}><div><b>{n}</b><small>{p}</small></div><span className={i < 2 ? "added" : ""}>{i < 2 ? "Added" : "Add"}</span></div>
            ))}
            <div className="pf-ph-bar">View order <b>₹600</b></div>
          </div>
        </div>
        <div className="pf-z pf-zl"><Float d={0.4}><div className="pf-chip"><small>Kitchen display</small><b>#2041 Table 6</b><em>New</em></div></Float></div>
        <div className="pf-z pf-zr"><Float d={1.2} dur={7}><div className="pf-chip"><small>Floor map</small><b>Table 6 seated</b><em>3 guests</em></div></Float></div>
        <div className="pf-z pf-zb"><Float d={0.8} dur={5.5}><div className="pf-chip"><small>Average prep time</small><b>14 min</b><em>Sample data</em></div></Float></div>
      </motion.div>
    </div>
  );
}

const rise = { hidden: { opacity: 0, y: 24 }, show: { opacity: 1, y: 0, transition: { duration: 0.8, ease: [0.22, 1, 0.36, 1] as [number, number, number, number] } } };

function Hero() {
  return (
    <header className="pf-hero">
      <motion.div className="pf-hero-copy" initial="hidden" animate="show" transition={{ staggerChildren: 0.12, delayChildren: 0.1 }}>
        <motion.span variants={rise} className="pf-badge"><i />The SCANZA Platform</motion.span>
        <motion.h1 variants={rise}>One platform, from the first scan to the final bill.</motion.h1>
        <motion.p variants={rise}>Guests order from their table. Your kitchen, floor team and office see it the moment it happens. SCANZA connects every step in one place.</motion.p>
        <motion.div variants={rise} className="pf-row">
          <Link className="pf-btn primary" to={buildTableQrPath("the-punjab-house", "T-05")}>Try Customer QR Menu <ArrowRight size={16} /></Link>
          <Link className="pf-btn ghost" to="/login">Sign in to Workspace</Link>
        </motion.div>
      </motion.div>
      <motion.div initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 1.1, delay: 0.35, ease: [0.22, 1, 0.36, 1] }}>
        <HeroVisual />
      </motion.div>
    </header>
  );
}

/* ---------- features ---------- */
const ITEMS = [["Paneer tikka", "₹320"], ["Dal makhani", "₹280"], ["Mango lassi", "₹140"]];
const TSTATE = ["rdy", "seat", "ord", "free", "seat", "seat", "rdy", "ord", "free", "seat", "ord", "seat"];

function Preview({ k }: { k: string }) {
  const [avail, setAvail] = useState([true, true, false]);
  const [split, setSplit] = useState(2);
  if (k === "menu") return (
    <div className="pf-pv">
      <div className="pf-pv-h"><b>Menu editor</b><span>Syncs to every table</span></div>
      {ITEMS.map(([n, p], i) => (
        <div key={n} className={"pf-pv-row" + (avail[i] ? "" : " off")}>
          <div><b>{n}</b><small>{avail[i] ? p : "Sold out"}</small></div>
          <button role="switch" aria-checked={avail[i]} aria-label={"Toggle " + n} className={"pf-sw" + (avail[i] ? " on" : "")} onClick={() => setAvail((a) => a.map((v, j) => (j === i ? !v : v)))}><i /></button>
        </div>
      ))}
      <p className="pf-note">{avail.every(Boolean) ? "Every dish is live for guests." : "Sold-out dishes disappear from guest menus instantly."}</p>
    </div>
  );
  if (k === "tables") return (
    <div className="pf-pv">
      <div className="pf-pv-h"><b>Floor map</b><span>Sample data</span></div>
      <div className="pf-tables">{TSTATE.map((t, i) => <span key={i} className={t}>{i + 1}</span>)}</div>
      <div className="pf-legend"><i className="free" />Free<i className="seat" />Seated<i className="ord" />Ordering<i className="rdy" />Ready</div>
    </div>
  );
  if (k === "kitchen") return (
    <div className="pf-pv">
      <div className="pf-pv-h"><b>Kitchen display</b><span>Sample data</span></div>
      <div className="pf-cols">
        {[["New", ["#2041 T6", "#2042 T3"]], ["Cooking", ["#2040 T2"]], ["Ready", ["#2039 T9"]]].map(([h, tk]) => (
          <div key={h as string}><small>{h}</small>{(tk as string[]).map((t) => <div className={"pf-tk " + (h as string).toLowerCase()} key={t}>{t}</div>)}</div>
        ))}
      </div>
    </div>
  );
  if (k === "pay") return (
    <div className="pf-pv">
      <div className="pf-pv-h"><b>Table 6 bill</b><span>Sample data</span></div>
      {[["Paneer tikka x2", "₹640"], ["Butter naan x4", "₹240"], ["Mango lassi x3", "₹360"]].map(([a, b]) => <div className="pf-pv-row" key={a}><b>{a}</b><small>{b}</small></div>)}
      <div className="pf-seg">{[1, 2, 3, 4].map((n) => <button key={n} className={n === split ? "on" : ""} onClick={() => setSplit(n)}>{n === 1 ? "No split" : "Split " + n}</button>)}</div>
      <div className="pf-per"><small>Each pays</small><b>₹{Math.round(1240 / split).toLocaleString("en-IN")}</b></div>
    </div>
  );
  if (k === "team") return (
    <div className="pf-pv">
      <div className="pf-pv-h"><b>Alerts for Aarav</b><span>Sample data</span></div>
      {[["Table 2", "Order ready to serve"], ["Table 9", "Asked for the bill"], ["Table 6", "Needs water refill"]].map(([a, b], i) => (
        <div className={"pf-pv-row" + (i ? "" : " hot")} key={a}><b><Bell size={13} /> {a}</b><small>{b}</small></div>
      ))}
    </div>
  );
  return (
    <div className="pf-pv">
      <div className="pf-pv-h"><b>Sales by hour</b><span>Sample data</span></div>
      <div className="pf-bars">{BARS.map((h, i) => <span key={i} style={{ height: h + "%", animationDelay: i * 40 + "ms" }} />)}</div>
      <p className="pf-note">Sample insight: lunch slows at the tandoor station after 1 pm.</p>
    </div>
  );
}

function Features() {
  const [a, setA] = useState(0);
  return (
    <section className="pf-sec" id="features">
      <div className="pf-head">
        <h2>Everything a service needs, connected</h2>
        <p>Six parts of the platform. Pick one to see it. Each works alone and gets better with the rest.</p>
      </div>
      <div className="pf-feat">
        <ul className="pf-list">
          {FEATS.map((f, i) => (
            <li key={f.id}>
              <button className={i === a ? "on" : ""} onClick={() => setA(i)} aria-pressed={i === a}>
                <span className="pf-ico"><f.icon size={18} /></span>
                <span><b>{f.t}</b><small>{f.d}</small></span>
              </button>
            </li>
          ))}
        </ul>
        <div className="pf-stage">
          <AnimatePresence mode="wait">
            <motion.div key={FEATS[a].id} className="pf-card" initial={{ opacity: 0, y: 16, rotateX: 8 }} animate={{ opacity: 1, y: 0, rotateX: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}>
              <Preview k={FEATS[a].id} />
            </motion.div>
          </AnimatePresence>
          <div className="pf-halo" />
        </div>
      </div>
    </section>
  );
}

/* ---------- customer to kitchen ---------- */
function Flow() {
  const [ref, vis] = useInView<HTMLDivElement>("-90px");
  const [step, setStep] = useState(0);
  const [run, setRun] = useState(0);
  useEffect(() => {
    if (!vis) return;
    let s = 0;
    const id = setInterval(() => {
      s = s >= LOG.length ? 0 : s + 1;
      setStep(s);
    }, 1200);
    return () => clearInterval(id);
  }, [vis, run]);
  const kStatus = step < 3 ? "" : step === 3 ? "New" : step === 4 ? "Cooking" : step === 5 ? "Ready" : "Served";
  return (
    <section className="pf-sec" id="flow">
      <div className="pf-head">
        <h2>From the customer's phone to the kitchen pass</h2>
        <p>One order, followed in real time. Times shown are an example.</p>
      </div>
      <div className="pf-flow" ref={ref}>
        <div className="pf-lane">
          <div className="pf-node">
            <small>Customer</small>
            <b>Table 6</b>
            <span className={"pf-st" + (step >= 2 ? " ok" : "")}>{step >= 2 ? "Order placed" : "Browsing the menu"}</span>
            <p>Paneer tikka, Butter naan</p>
          </div>
          <div className="pf-link">{step === 2 && <i key="a" className="pf-dot" />}</div>
          <div className="pf-node core">
            <span className="pf-core-ico"><QrCode size={20} /></span>
            <b>SCANZA</b>
            <small>Routes, tracks and records</small>
          </div>
          <div className="pf-link">{step === 3 && <i key="b" className="pf-dot" />}{step === 5 && <i key="c" className="pf-dot rev" />}</div>
          <div className="pf-node">
            <small>Kitchen</small>
            <b>Order #2041</b>
            <span className={"pf-st" + (kStatus ? " ok" : "")}>{kStatus || "Waiting for orders"}</span>
            <p>Waiter alerted when ready</p>
          </div>
        </div>
        <div className="pf-log">
          <div className="pf-log-h"><b>Order timeline</b><button onClick={() => { setStep(0); setRun((r) => r + 1); }}><RotateCcw size={13} /> Replay</button></div>
          <ol>
            {LOG.map(([t, e], i) => (
              <li key={t} className={(i < step ? "in" : "") + (i === step - 1 ? " now" : "")}><time>{t}</time><span>{e}</span></li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

/* ---------- cta + footer ---------- */
function CTA() {
  return (
    <section className="pf-ctaw" id="cta">
      <div className="pf-cta">
        <div className="pf-ring" />
        <h2>Bring your whole restaurant onto one platform.</h2>
        <p>We are onboarding the first restaurants. Tell us how you run service today and we will show you how SCANZA fits.</p>
        <div className="pf-row center">
          <Link className="pf-btn primary" to="/signup">Create workspace <ArrowRight size={16} /></Link>
          <Link className="pf-btn ghost" to="/res/the-punjab-house/kds">Open Kitchen Display</Link>
        </div>
      </div>
    </section>
  );
}

export default function Platform() {
  return (
    <div className="pf">
      <Hero />
      <main>
        <Workflow />
        <Features />
        <Flow />
      </main>
      <CTA />
    </div>
  );
}