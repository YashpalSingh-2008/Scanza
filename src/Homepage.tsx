import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Float, Html, Line, RoundedBox } from "@react-three/drei";
import { AnimatePresence, motion, useMotionValue, useSpring, useTransform } from "framer-motion";
import * as THREE from "three";
import {
  Armchair, ArrowRight, BarChart3, Bell, BookOpen, Boxes, ChefHat, CreditCard, QrCode, ShoppingBag, Sparkles as SparkIcon, UserCog, Users,
} from "lucide-react";
import "./Homepage.css";

/* ---------- data ---------- */
// Modules are listed in the order an order travels through the restaurant.
const MODS = [
  { id: "Customer", icon: Users, d: "Guests order from their own phone. No app to install, no waiting for a free waiter.", s: "A guest sits down at table 6" },
  { id: "QR ordering", icon: QrCode, d: "Every table has its own code. A scan opens the menu and links the order to that exact seat.", s: "They scan the code and open the menu" },
  { id: "Kitchen", icon: ChefHat, d: "Orders land on a kitchen display the second they are placed, sorted by what needs to cook first.", s: "The order lands on the kitchen display" },
  { id: "Staff", icon: UserCog, d: "Waiters get alerts for the tables they own, so service stays in step with the kitchen.", s: "The waiter is alerted for table 6" },
  { id: "Table", icon: Armchair, d: "See which tables are free, seated, ordering or ready for the bill, updated as it happens.", s: "Table 6 updates on the floor map" },
  { id: "Payments", icon: CreditCard, d: "Bills close at the table. Every payment is matched to its order automatically.", s: "The bill is settled at the table" },
  { id: "Management", icon: Boxes, d: "Owners see every order, shift and station in one place, across one branch or many.", s: "The owner sees it in the live view" },
  { id: "Analytics", icon: BarChart3, d: "Sales trends, busy hours and preparation times turn into decisions, not spreadsheets.", s: "Every order sharpens the numbers" },
];

const CAPS = [
  { t: "Smart QR ordering", d: "One scan from table to order.", icon: QrCode, k: "qr" },
  { t: "Digital menu", d: "Edit a dish once, it changes everywhere.", icon: BookOpen, k: "menu" },
  { t: "Kitchen management", d: "A live ticket rail for every station.", icon: ChefHat, k: "kitchen" },
  { t: "Table management", d: "Know every table at a glance.", icon: Armchair, k: "tables" },
  { t: "Staff operations", d: "The right waiter at the right table.", icon: UserCog, k: "staff" },
  { t: "Billing and payments", d: "Split, settle and reconcile.", icon: CreditCard, k: "pay" },
  { t: "Analytics", d: "See what sells and when.", icon: BarChart3, k: "bars" },
  { t: "Inventory", d: "Stock that moves with every order.", icon: Boxes, k: "stock" },
  { t: "AI insights", d: "Plain-language answers about your restaurant.", icon: SparkIcon, k: "ai" },
];

const STEPS = [
  { t: "Customer scans the QR code", d: "A code on the table opens the restaurant instantly.", icon: QrCode },
  { t: "Customer explores the menu", d: "Photos, prices and options, always current.", icon: BookOpen },
  { t: "Customer places the order", d: "The order is tied to the table, no waiter needed.", icon: ShoppingBag },
  { t: "Kitchen receives it", d: "Tickets appear on the kitchen display in real time.", icon: ChefHat },
  { t: "Staff runs the table", d: "Service alerts keep every table moving.", icon: Bell },
  { t: "Management tracks everything", d: "Orders, revenue and timings update live.", icon: BarChart3 },
];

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

function useCount(to: number, on: boolean, dur = 1400) {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (!on) return;
    let raf = 0;
    const s = performance.now();
    const f = (t: number) => {
      const p = Math.min(1, (t - s) / dur);
      setV(to * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(f);
    };
    raf = requestAnimationFrame(f);
    return () => cancelAnimationFrame(raf);
  }, [to, on, dur]);
  return v;
}

/* ---------- 3D: the order journey ---------- */
const N = MODS.length;
const POS = MODS.map((_, i) => {
  const a = (i / N) * Math.PI * 2 - Math.PI / 2;
  return new THREE.Vector3(Math.cos(a) * 3.6, Math.sin(i * 1.7) * 0.45, Math.sin(a) * 3.6);
});
const CURVE = new THREE.CatmullRomCurve3(POS, true, "catmullrom", 0.5);
const RING_PTS = CURVE.getPoints(160);
const EDGES = new THREE.EdgesGeometry(new THREE.BoxGeometry(0.96, 0.96, 0.96));
const C_ON = new THREE.Color("#526B56");
const C_OFF = new THREE.Color("#F8F8F3");
const TMP = new THREE.Vector3();

function ModuleNode({ i, active, interactive, onSelect }: { i: number; active: boolean; interactive: boolean; onSelect: (i: number) => void }) {
  const mat = useRef<THREE.MeshStandardMaterial>(null);
  const grp = useRef<THREE.Group>(null);
  const Ic = MODS[i].icon;
  useFrame((_, dt) => {
    mat.current?.color.lerp(active ? C_ON : C_OFF, 1 - Math.pow(0.001, dt));
    if (grp.current) {
      const s = grp.current.scale.x + ((active ? 1.18 : 1) - grp.current.scale.x) * Math.min(1, dt * 6);
      grp.current.scale.setScalar(s);
    }
  });
  const p = POS[i];
  return (
    <group>
      <Line points={[[0, -0.2, 0], [p.x, p.y, p.z]]} color="#526B56" lineWidth={active ? 1.6 : 0.7} transparent opacity={active ? 0.75 : 0.22} />
      <group position={p}>
        <Float speed={1.3} floatIntensity={0.25} rotationIntensity={0.1}>
          <group
            ref={grp}
            onPointerOver={interactive ? (e) => { e.stopPropagation(); onSelect(i); document.body.style.cursor = "pointer"; } : undefined}
            onPointerOut={interactive ? () => { document.body.style.cursor = "auto"; } : undefined}
            onClick={interactive ? (e) => { e.stopPropagation(); onSelect(i); } : undefined}
          >
            <RoundedBox args={[0.95, 0.95, 0.95]} radius={0.14} smoothness={3}>
              <meshStandardMaterial ref={mat} color="#F8F8F3" roughness={0.6} metalness={0.05} />
            </RoundedBox>
            <lineSegments geometry={EDGES}>
              <lineBasicMaterial color="#7C927C" transparent opacity={0.8} />
            </lineSegments>
          </group>
          <Html center position={[0, -0.95, 0]} zIndexRange={[5, 0]} style={{ pointerEvents: "none" }}>
            <div className={"node-label" + (active ? " on" : "")}><Ic size={13} />{MODS[i].id}</div>
          </Html>
        </Float>
      </group>
    </group>
  );
}

function Scene({ mode, active, onSelect }: { mode: "hero" | "eco"; active: number; onSelect: (i: number) => void }) {
  const rig = useRef<THREE.Group>(null);
  const wire = useRef<THREE.Mesh>(null);
  const gem = useRef<THREE.Mesh>(null);
  const tok = useRef<THREE.Group>(null);
  const halo = useRef<THREE.Mesh>(null);
  const last = useRef(-1);
  const { size } = useThree();
  const k = Math.min(1, Math.max(0.5, size.width / 720));
  useFrame((s, dt) => {
    const el = s.clock.elapsedTime;
    const t = (el * 0.06) % 1;
    CURVE.getPointAt(t, TMP);
    tok.current?.position.copy(TMP);
    halo.current?.scale.setScalar(1 + 0.25 * Math.sin(el * 4));
    if (mode === "hero") {
      const idx = Math.round(t * N) % N;
      if (idx !== last.current) { last.current = idx; onSelect(idx); }
    }
    if (rig.current) rig.current.rotation.y = Math.sin(el * 0.15) * 0.22;
    if (wire.current) wire.current.rotation.y += dt * 0.25;
    if (gem.current) gem.current.rotation.y -= dt * 0.35;
    s.camera.position.x += (s.pointer.x * 1.2 - s.camera.position.x) * 0.04;
    s.camera.position.y += (s.pointer.y * 0.5 + 4.6 - s.camera.position.y) * 0.04;
    s.camera.lookAt(0, -0.2, 0);
  });
  return (
    <>
      <hemisphereLight args={["#ffffff", "#b4c4b2", 1.0]} />
      <directionalLight position={[3, 7, 4]} intensity={1.3} />
      <group scale={k}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -1.4, 0]}>
          <circleGeometry args={[5.3, 80]} />
          <meshBasicMaterial color="#F3F5EF" transparent opacity={0.85} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -1.39, 0]}>
          <ringGeometry args={[5.25, 5.3, 96]} />
          <meshBasicMaterial color="#7C927C" transparent opacity={0.55} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -1.39, 0]}>
          <ringGeometry args={[2.2, 2.23, 96]} />
          <meshBasicMaterial color="#7C927C" transparent opacity={0.35} />
        </mesh>
        <group ref={rig}>
          <mesh position={[0, -0.45, 0]}>
            <cylinderGeometry args={[1.05, 1.25, 0.32, 48]} />
            <meshStandardMaterial color="#F8F8F3" roughness={0.6} />
          </mesh>
          <mesh position={[0, -0.28, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[1.12, 0.035, 12, 64]} />
            <meshStandardMaterial color="#526B56" />
          </mesh>
          <mesh ref={gem} position={[0, 0.45, 0]}>
            <icosahedronGeometry args={[0.6, 0]} />
            <meshStandardMaterial color="#354B3A" roughness={0.4} metalness={0.15} flatShading />
          </mesh>
          <mesh ref={wire} position={[0, 0.45, 0]}>
            <icosahedronGeometry args={[0.95, 1]} />
            <meshBasicMaterial color="#7C927C" wireframe transparent opacity={0.5} />
          </mesh>
          <Line points={RING_PTS} color="#526B56" lineWidth={1} transparent opacity={0.5} />
          {MODS.map((_, i) => (
            <ModuleNode key={i} i={i} active={active === i} interactive={mode === "eco"} onSelect={onSelect} />
          ))}
          <group ref={tok}>
            <mesh>
              <sphereGeometry args={[0.13, 20, 20]} />
              <meshStandardMaterial color="#354B3A" />
            </mesh>
            <mesh ref={halo}>
              <sphereGeometry args={[0.26, 20, 20]} />
              <meshBasicMaterial color="#7C927C" transparent opacity={0.3} />
            </mesh>
          </group>
        </group>
      </group>
    </>
  );
}

function Stage({ mode, active, onSelect }: { mode: "hero" | "eco"; active: number; onSelect: (i: number) => void }) {
  const [ref, vis] = useInView<HTMLDivElement>("100px");
  return (
    <div ref={ref} className={"stage stage-" + mode}>
      <Canvas dpr={[1, 1.5]} frameloop={vis ? "always" : "never"} camera={{ position: [0, 4.6, 9.5], fov: 38 }} gl={{ antialias: true, powerPreference: "high-performance" }}>
        <Scene mode={mode} active={active} onSelect={onSelect} />
      </Canvas>
    </div>
  );
}

/* ---------- small UI pieces ---------- */
function Tilt({ children, className, delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const sx = useSpring(x, { stiffness: 150, damping: 20 });
  const sy = useSpring(y, { stiffness: 150, damping: 20 });
  const rx = useTransform(sy, [-0.5, 0.5], [4, -4]);
  const ry = useTransform(sx, [-0.5, 0.5], [-4, 4]);
  return (
    <motion.div
      className={className}
      style={{ rotateX: rx, rotateY: ry, transformPerspective: 900 }}
      initial={{ opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-40px" }}
      transition={{ duration: 0.6, delay, ease: [0.22, 1, 0.36, 1] }}
      onMouseMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        x.set((e.clientX - r.left) / r.width - 0.5);
        y.set((e.clientY - r.top) / r.height - 0.5);
      }}
      onMouseLeave={() => { x.set(0); y.set(0); }}
    >
      {children}
    </motion.div>
  );
}

function QRGrid() {
  return (
    <div className="qr-grid">
      {Array.from({ length: 49 }).map((_, i) => (
        <span key={i} className={(i * 7 + (i % 5)) % 3 === 0 || [0, 1, 7, 6, 5, 12, 42, 43, 35, 48, 47, 41].includes(i) ? "on" : ""} />
      ))}
      <i className="scanline" />
    </div>
  );
}

const BARS = [38, 52, 44, 66, 58, 74, 62, 86, 70, 92, 80, 98];

function Viz({ k }: { k: string }) {
  switch (k) {
    case "qr": return <div className="viz viz-qr"><QRGrid /><div className="viz-note"><b>Table 6</b><span>Menu opened in one scan</span></div></div>;
    case "menu": return <div className="viz">{[["Paneer tikka", "₹320"], ["Butter naan", "₹60"]].map(([a, b]) => <div className="row" key={a}><span>{a}</span><em>{b}</em></div>)}</div>;
    case "kitchen": return <div className="viz">{["#2041", "#2042"].map((t, i) => <div className={"tick t" + i} key={t}><b>{t}</b><span>{["04:12", "00:35"][i]}</span></div>)}</div>;
    case "tables": return <div className="viz dots">{Array.from({ length: 10 }).map((_, i) => <span key={i} className={["free", "seat", "ord", "rdy"][(i * 5) % 4]} />)}</div>;
    case "staff": return <div className="viz staff">{["A", "R", "M", "S"].map((c) => <span key={c}>{c}</span>)}<p>3 on the floor</p></div>;
    case "pay": return <div className="viz pay"><div className="card"><i /><b>Paid</b></div><div className="split"><span>Split 3 ways</span><em>₹1,240</em></div></div>;
    case "bars": return <div className="viz bars">{BARS.map((h, i) => <span key={i} style={{ height: h + "%" }} />)}</div>;
    case "stock": return <div className="viz">{[["Paneer", 72], ["Cream", 18]].map(([n, v]) => <div className="meter" key={n}><span>{n}</span><i><b style={{ width: v + "%" }} /></i></div>)}</div>;
    default: return <div className="viz ai"><div className="orb" /><p>Sample insight: lunch slows at the tandoor after 1 pm.</p></div>;
  }
}

/* ---------- sections ---------- */
// function Navbar() {
//   const [open, setOpen] = useState(false);
//   const [scrolled, setScrolled] = useState(false);

//   useEffect(() => {
//     const handleScroll = () => {
//       setScrolled(window.scrollY > 40);
//     };

//     handleScroll();

//     window.addEventListener("scroll", handleScroll, { passive: true });

//     return () => window.removeEventListener("scroll", handleScroll);
//   }, []);

//   const links = [
//     ["Platform", "/platform"],
//     ["Solutions", "/ecosystem"],
//     ["How it works", "/experience"],
//     ["Pricing", "/cta"],
//   ];

//   return (
//     <nav className={`nav ${scrolled ? "scrolled" : ""} ${open ? "menu-open" : ""}`}>
//       <div className="nav-in">

//         <a href="/" className="logo">
//           <span className="logo-mark" />
//           <span className="logo-text">SCANZA</span>
//         </a>

//         <div className={`nav-links ${open ? "open" : ""}`}>
//           {links.map(([label, href]) => (
//             <a
//               key={label}
//               href={href}
//               onClick={() => setOpen(false)}
//             >
//               {label}
//             </a>
//           ))}

//           <a
//             href="#cta"
//             className="nav-login"
//             onClick={() => setOpen(false)}
//           >
//             Login
//           </a>
//         </div>

//         <a href="#cta" className="btn primary sm nav-demo">
//           Book a demo
//           <ArrowUpRight size={15} />
//         </a>

//         <button
//           className="nav-toggle"
//           aria-label="Toggle navigation"
//           aria-expanded={open}
//           onClick={() => setOpen(!open)}
//         >
//           {open ? <X size={20} /> : <Menu size={20} />}
//         </button>

//       </div>
//     </nav>
//   );
// }

const rise = { hidden: { opacity: 0, y: 24 }, show: { opacity: 1, y: 0, transition: { duration: 0.8, ease: [0.22, 1, 0.36, 1] as [number, number, number, number] } } };

function Hero() {
  const [stage, setStage] = useState(0);
  return (
    <header className="hero" id="top">
      <div className="hero-bg" aria-hidden="true" />
      <div className="hero-inner">
        <motion.div className="hero-copy" initial="hidden" animate="show" transition={{ staggerChildren: 0.12, delayChildren: 0.1 }}>
          <motion.div variants={rise} className="badge"><i />The restaurant operating system</motion.div>
          <motion.h1 variants={rise}>Your restaurant.<br /><span>One smarter system.</span></motion.h1>
          <motion.p variants={rise}>From the first scan to the final serve. Connect your customers, kitchen, team and business with one powerful restaurant operating platform.</motion.p>
          <motion.div variants={rise} className="cta-row">
            <a className="btn primary" href="#ecosystem">Explore SCANZA <ArrowRight size={16} /></a>
            <a className="btn ghost" href="#cta">Book a demo</a>
          </motion.div>
          <motion.div variants={rise} className="journey">
            <div className="journey-ticks">{MODS.map((m, i) => <i key={m.id} className={i <= stage ? "on" : ""} />)}</div>
            <div className="journey-text">
              <small>Order #2041, live demo</small>
              <AnimatePresence mode="wait">
                <motion.p key={stage} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.3 }}>{MODS[stage].s}</motion.p>
              </AnimatePresence>
            </div>
          </motion.div>
        </motion.div>
        <motion.div className="hero-scene" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 1.2, delay: 0.3, ease: [0.22, 1, 0.36, 1] }}>
          <Stage mode="hero" active={stage} onSelect={setStage} />
        </motion.div>
      </div>
    </header>
  );
}

function Ecosystem() {
  const [a, setA] = useState(0);
  const M = MODS[a];
  const Ic = M.icon;
  return (
    <section className="sec" id="ecosystem">
      <div className="sec-head">
        <h2>One core. Every part of the restaurant.</h2>
        <p>SCANZA sits at the centre and links the guest, the table, the kitchen, the floor and the office. Hover or tap a node to see what it does.</p>
      </div>
      <div className="eco-wrap">
        <Stage mode="eco" active={a} onSelect={setA} />
        <AnimatePresence mode="wait">
          <motion.aside key={a} className="eco-panel glass" initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.3 }}>
            <Ic size={24} />
            <h3>{M.id}</h3>
            <p>{M.d}</p>
          </motion.aside>
        </AnimatePresence>
      </div>
      <div className="chips">
        {MODS.map((m, i) => <button key={m.id} className={i === a ? "on" : ""} onClick={() => setA(i)}>{m.id}</button>)}
      </div>
    </section>
  );
}

function Capabilities() {
  return (
    <section className="sec" id="platform">
      <div className="sec-head">
        <h2>The SCANZA Platform</h2>
        <p>Nine modules, each useful alone. Together they remove the gaps between front of house, kitchen and office.</p>
      </div>
      <div className="grid">
        {CAPS.map((c, i) => (
          <Tilt key={c.t} className="cap glass" delay={(i % 3) * 0.08}>
            <div className="cap-top"><span className="cap-ico"><c.icon size={17} /></span><h3>{c.t}</h3></div>
            <p>{c.d}</p>
            <Viz k={c.k} />
          </Tilt>
        ))}
      </div>
    </section>
  );
}

function StepScreen({ s }: { s: number }) {
  if (s === 0) return <div className="scr center"><QRGrid /><p>Table 6 detected</p></div>;
  if (s === 1) return <div className="scr">{[["Paneer tikka", "₹320"], ["Dal makhani", "₹280"], ["Butter naan", "₹60"]].map(([a, b]) => <div className="row" key={a}><span>{a}</span><em>{b}</em></div>)}</div>;
  if (s === 2) return <div className="scr center"><div className="check">✓</div><p>Order sent to the kitchen</p><small>2 items for Table 6</small></div>;
  if (s === 3) return <div className="scr"><div className="ticket"><b>#2041 Table 6</b><span>Paneer tikka, Butter naan</span><em>New</em></div><div className="ticket dim"><b>#2040 Table 2</b><span>Dal makhani</span><em>Cooking</em></div></div>;
  if (s === 4) return <div className="scr">{[["Table 2", "Ready to serve"], ["Table 6", "Order in kitchen"], ["Table 9", "Asked for bill"]].map(([a, b]) => <div className="row" key={a}><span>{a}</span><em>{b}</em></div>)}</div>;
  return <div className="scr"><div className="viz bars tall">{BARS.map((h, i) => <span key={i} style={{ height: h + "%" }} />)}</div><p className="mut">Live across every station</p></div>;
}

function HowItWorks() {
  const [s, setS] = useState(0);
  const [hold, setHold] = useState(false);
  useEffect(() => {
    if (hold) return;
    const id = setInterval(() => setS((v) => (v + 1) % STEPS.length), 3600);
    return () => clearInterval(id);
  }, [hold]);
  return (
    <section className="sec" id="experience">
      <div className="sec-head">
        <span className="tag">The Experience</span>
        <h2>From scan. To seamless service.</h2>
        <p>Follow one order through the whole restaurant.</p>
      </div>
      <div className="how">
        <ol className="steps" onMouseEnter={() => setHold(true)} onMouseLeave={() => setHold(false)}>
          {STEPS.map((st, i) => (
            <li key={st.t}>
              <button className={i === s ? "on" : ""} onClick={() => setS(i)}>
                <span className="n">{i + 1}</span>
                <span><b>{st.t}</b><small>{st.d}</small></span>
              </button>
            </li>
          ))}
        </ol>
        <div className="device-stage">
          <motion.div className="device" animate={{ rotateY: -14 + s * 5, rotateX: 8 }} transition={{ type: "spring", stiffness: 60, damping: 14 }}>
            <div className="device-bar"><i /><i /><i /><span>{STEPS[s].t}</span></div>
            <AnimatePresence mode="wait">
              <motion.div key={s} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
                <StepScreen s={s} />
              </motion.div>
            </AnimatePresence>
          </motion.div>
          <div className="device-glow" />
        </div>
      </div>
    </section>
  );
}

function Dashboard() {
  const [ref, vis] = useInView<HTMLDivElement>("-80px");
  const [live, setLive] = useState(0);
  useEffect(() => {
    if (!vis) return;
    const id = setInterval(() => setLive((v) => v + 1), 3200);
    return () => clearInterval(id);
  }, [vis]);
  const orders = useCount(184 + live, vis);
  const rev = useCount(86400 + live * 420, vis);
  const prep = useCount(14.2, vis);
  const tables = useCount(18, vis);
  const pts = [30, 44, 38, 56, 50, 72, 64, 88, 76, 96, 84, 110];
  const line = pts.map((p, i) => `${i === 0 ? "M" : "L"}${(i * 400) / 11},${130 - p}`).join(" ");
  const tstate = ["rdy", "seat", "ord", "free", "seat", "seat", "rdy", "ord", "free", "seat", "ord", "seat"];
  return (
    <section className="sec" id="command">
      <div className="sec-head">
        <h2>The Command Center</h2>
        <p>A preview of the SCANZA dashboard. All figures below are sample data for demonstration, not real restaurant statistics.</p>
      </div>
      <div className="dash-stage" ref={ref}>
        <motion.div className="dash glass" initial={{ rotateX: 28, opacity: 0.2 }} whileInView={{ rotateX: 9, opacity: 1 }} viewport={{ once: true, margin: "-120px" }} transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1] }}>
          <div className="dash-head"><b>Evening service</b><span className="live"><i />Live demo</span><em>Sample data</em></div>
          <div className="kpis">
            <div><small>Revenue today</small><b>₹{Math.round(rev).toLocaleString("en-IN")}</b></div>
            <div><small>Orders</small><b>{Math.round(orders)}</b></div>
            <div><small>Active tables</small><b>{Math.round(tables)}/24</b></div>
            <div><small>Avg prep time</small><b>{prep.toFixed(1)} min</b></div>
          </div>
          <div className="dash-grid">
            <div className="panel chart">
              <small>Sales trend, last 12 hours</small>
              <svg viewBox="0 0 400 140" preserveAspectRatio="none">
                <defs><linearGradient id="sz-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#526B56" stopOpacity="0.28" /><stop offset="1" stopColor="#526B56" stopOpacity="0" /></linearGradient></defs>
                <path d={line + " L400,140 L0,140 Z"} fill="url(#sz-g)" />
                <motion.path d={line} fill="none" stroke="#526B56" strokeWidth="2.5" initial={{ pathLength: 0 }} animate={{ pathLength: vis ? 1 : 0 }} transition={{ duration: 1.6 }} />
              </svg>
            </div>
            <div className="panel">
              <small>Kitchen activity</small>
              {[["#2041", "Table 6", "New"], ["#2040", "Table 2", "Cooking"], ["#2039", "Table 9", "Ready"]].map(([a, b, c]) => <div className="row" key={a}><span>{a} {b}</span><em>{c}</em></div>)}
            </div>
            <div className="panel">
              <small>Floor map</small>
              <div className="viz dots big">{tstate.map((t, i) => <span key={i} className={t} />)}</div>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}

function CTA() {
  return (
    <section className="cta-wrap" id="cta">
      <div className="cta">
        <div className="cta-ring" />
        <h2>Your restaurant deserves a smarter way to operate.</h2>
        <p>Join the early access list and help shape the first restaurant operating system built around the whole restaurant.</p>
        <div className="cta-row">
          <a className="btn primary" href="mailto:hello@scanza.in">Get started</a>
          <a className="btn ghost" href="mailto:hello@scanza.in?subject=Book%20a%20demo">Book a demo</a>
        </div>
      </div>
    </section>
  );
}

// function Footer() {
//   const cols: [string, string[]][] = [
//     ["Platform", ["QR ordering", "Digital menu", "Kitchen display", "Table management"]],
//     ["Product", ["Analytics", "Inventory", "AI insights", "Roadmap"]],
//     ["Company", ["About", "Careers", "Press", "Privacy"]],
//   ];
//   return (
//     <footer className="footer">
//       <div className="foot-in">
//         <div className="foot-brand">
//           <a href="#top" className="logo"><span className="logo-mark" />SCANZA</a>
//           <p>A restaurant operating system that connects guests, kitchen, staff and management in one platform.</p>
//         </div>
//         {cols.map(([h, items]) => (
//           <div key={h} className="foot-col"><h4>{h}</h4>{items.map((i) => <a key={i} href="#platform">{i}</a>)}</div>
//         ))}
//         <div className="foot-col"><h4>Contact</h4><a href="mailto:hello@scanza.in">hello@scanza.in</a><span className="mut"><Clock size={13} /> Mon to Sat, 10am to 7pm IST</span></div>
//         <div className="copy">© {new Date().getFullYear()} SCANZA. All rights reserved.</div>
//       </div>
//     </footer>
//   );
// }

export default function Homepage() {
  return (
    <div className="sz">
      {/* <Navbar /> */}
      <Hero />
      <main>
        <Ecosystem />
        <Capabilities />
        <HowItWorks />
        <Dashboard />
      </main>
      <CTA />
    </div>
  );
}