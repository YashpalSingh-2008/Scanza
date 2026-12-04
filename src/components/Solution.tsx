import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Canvas, useFrame } from "@react-three/fiber";
import { Line } from "@react-three/drei";
import * as THREE from "three";
import {
  ArrowRight,
  BookOpen,
  Building2,
  Check,
  ChefHat,
  Clock,
  Coffee,
  Layers,
  Pause,
  Play,
  QrCode,
  Receipt,
  UtensilsCrossed,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import "./Solution.css";

/* ------------------------------------------------------------------ */
/*  Types & data                                                       */
/* ------------------------------------------------------------------ */

type Mode = "chaos" | "aligned";

interface LayerInfo {
  title: string;
  caption: string;
  icon: LucideIcon;
}

interface Problem {
  tab: string;
  icon: LucideIcon;
  title: string;
  badStat: string;
  goodStat: string;
  bad: string[];
  good: string[];
}

interface MockRow {
  a: string;
  b: string;
  tone: "new" | "wait" | "ok";
}

interface Format {
  tab: string;
  hint: string;
  icon: LucideIcon;
  problem: string;
  solution: string;
  modules: string[];
  window: string;
  rows: MockRow[];
}

const LAYERS: LayerInfo[] = [
  {
    title: "Tables & Guests",
    caption:
      "Guests scan the table QR, browse the live menu and order from their own phone. No app, no waiting for a waiter.",
    icon: QrCode,
  },
  {
    title: "SCANZA Sync Engine",
    caption:
      "Every order is checked, tagged with its table and routed the moment it is placed. Nothing is re-typed or lost.",
    icon: Layers,
  },
  {
    title: "Kitchen & Billing Pass",
    caption:
      "The kitchen sees a clean ticket queue with timers, and the bill stays attached to the table until it is settled.",
    icon: ChefHat,
  },
];

const PROBLEMS: Problem[] = [
  {
    tab: "Table & Ordering",
    icon: QrCode,
    title: "Guests wait to order, staff wait to be free",
    badStat: "12+ min lost",
    goodStat: "Under 60 sec",
    bad: [
      "Guest sits down and waits for a menu",
      "Waiter is busy elsewhere, order is delayed",
      "Order is written by hand and may be misheard",
    ],
    good: [
      "Guest scans the table QR and the menu opens",
      "Items and add-ons are chosen on their phone",
      "Order reaches the kitchen tagged with the table",
    ],
  },
  {
    tab: "Menu Management",
    icon: BookOpen,
    title: "Paper menus go out of date the day you print them",
    badStat: "Reprint every change",
    goodStat: "One-click updates",
    bad: [
      "Price or item changes need a new print run",
      "Sold-out dishes are found out after ordering",
      "Different tables see different versions",
    ],
    good: [
      "Edit price, photo or description once",
      "Mark an item unavailable and it disappears everywhere",
      "Every table sees the same live menu",
    ],
  },
  {
    tab: "Kitchen Communication",
    icon: ChefHat,
    title: "Handwritten slips get lost between floor and kitchen",
    badStat: "Slips and shouting",
    goodStat: "Structured tickets",
    bad: [
      "Slips are carried by hand and can go missing",
      "Handwriting and shorthand cause wrong dishes",
      "Nobody can see what is delayed",
    ],
    good: [
      "Tickets appear instantly on the kitchen screen",
      "Each dish, note and table is clearly listed",
      "Prep timers show what needs attention first",
    ],
  },
  {
    tab: "Billing & Table Turn",
    icon: Receipt,
    title: "Guests have finished, but the table is still occupied",
    badStat: "15 min for the check",
    goodStat: "Bill on the phone",
    bad: [
      "Guest waves around to ask for the bill",
      "Staff print and carry the check to the table",
      "Splitting among friends is done by hand",
    ],
    good: [
      "Guest opens the live bill from the same QR",
      "Items are already added up, taxes included",
      "Splitting is handled on the phone",
    ],
  },
];

const FORMATS: Format[] = [
  {
    tab: "Cafes & Quick Service",
    hint: "High volume, lean team",
    icon: Coffee,
    problem:
      "Queues at the counter and a small team that cannot take every order at peak hours.",
    solution:
      "Table and counter QR codes let guests order themselves, so the team makes drinks instead of taking orders.",
    modules: ["Table & Counter QR", "Instant menu", "Quick add-ons", "Fast settlement"],
    window: "Counter view",
    rows: [
      { a: "T2 · Cold coffee ×2", b: "New", tone: "new" },
      { a: "Counter · Cappuccino", b: "Making", tone: "wait" },
      { a: "T5 · Sandwich", b: "Ready", tone: "ok" },
    ],
  },
  {
    tab: "Casual & Fine Dining",
    hint: "Full floor and kitchen sync",
    icon: UtensilsCrossed,
    problem:
      "Multiple courses, many tables and a kitchen that needs to know exactly what each table has asked for.",
    solution:
      "Table-aware ordering feeds the kitchen screen, alerts waiters when food is ready and keeps each table's bill together.",
    modules: ["Table-aware ordering", "Kitchen display", "Waiter alerts", "Split billing"],
    window: "Floor view",
    rows: [
      { a: "T7 · Paneer tikka, 2 mains", b: "Preparing", tone: "wait" },
      { a: "T3 · Dessert round", b: "New", tone: "new" },
      { a: "T9 · Bill requested", b: "Pending", tone: "ok" },
    ],
  },
  {
    tab: "Multi-Branch Groups",
    hint: "Centralised control",
    icon: Building2,
    problem:
      "Menus and prices drift between outlets, and the owner has no single view of how each branch is doing.",
    solution:
      "One menu managed centrally with branch-level overrides, plus a dashboard that compares outlets side by side.",
    modules: ["Central menu control", "Branch dashboards", "Cross-outlet analytics"],
    window: "Group view",
    rows: [
      { a: "Branch A · 42 orders", b: "Live", tone: "ok" },
      { a: "Branch B · Menu update", b: "Synced", tone: "new" },
      { a: "Branch C · 18 orders", b: "Live", tone: "ok" },
    ],
  },
];

const HERO_MS = 3800;
const PROBLEM_MS = 5200;
const FORMAT_MS = 5400;

/* ------------------------------------------------------------------ */
/*  Hooks                                                              */
/* ------------------------------------------------------------------ */

/** True while the element is on screen. Used to pause WebGL off-screen. */
function useInView<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [vis, setVis] = useState(true);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVis(e.isIntersecting), {
      threshold: 0.05,
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return [ref, vis] as const;
}

/** Index that advances in a loop. The progress bar's CSS animation ends
 *  -> calls next(), so the bar and the loop never drift apart, and
 *  pausing the bar also pauses the loop. */
function useCycle(length: number) {
  const [index, setIndex] = useState(0);
  const next = () => setIndex((i) => (i + 1) % length);
  return [index, setIndex, next] as const;
}

/* ------------------------------------------------------------------ */
/*  3D: isometric restaurant stack                                     */
/* ------------------------------------------------------------------ */

const BASE_Y = [1.7, 0, -1.7];
const CHAOS = [
  { x: -0.55, y: 2.1, rx: 0.1, rz: 0.14 },
  { x: 0.45, y: 0, rx: -0.07, rz: -0.11 },
  { x: -0.35, y: -2.1, rx: 0.11, rz: 0.15 },
];

const C = {
  ivory: "#F8F8F3",
  sage: "#526B56",
  sage2: "#7C927C",
  deep: "#354B3A",
};

function LayerSlab({
  index,
  mode,
  active,
  onSelect,
  children,
}: {
  index: number;
  mode: Mode;
  active: boolean;
  onSelect: (i: number) => void;
  children: ReactNode;
}) {
  const ref = useRef<THREE.Group>(null);

  useFrame((_, dt) => {
    const g = ref.current;
    if (!g) return;
    const k = 1 - Math.exp(-dt * 4);
    const t =
      mode === "aligned"
        ? { x: 0, y: BASE_Y[index], rx: 0, rz: 0 }
        : CHAOS[index];
    g.position.x += (t.x - g.position.x) * k;
    g.position.y += (t.y - g.position.y) * k;
    g.rotation.x += (t.rx - g.rotation.x) * k;
    g.rotation.z += (t.rz - g.rotation.z) * k;
  });

  return (
    <group
      ref={ref}
      position={[0, BASE_Y[index], 0]}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(index);
      }}
      onPointerOver={() => (document.body.style.cursor = "pointer")}
      onPointerOut={() => (document.body.style.cursor = "")}
    >
      <mesh>
        <boxGeometry args={[4.4, 0.22, 3.1]} />
        <meshStandardMaterial
          color={active ? C.sage2 : C.ivory}
          roughness={0.65}
        />
      </mesh>
      <group position={[0, 0.11, 0]}>{children}</group>
    </group>
  );
}

function TablesLayer() {
  const spots: [number, number][] = [
    [-1.3, -0.5],
    [1.2, -0.6],
    [0, 0.8],
  ];
  return (
    <>
      {spots.map(([x, z], i) => (
        <group key={i} position={[x, 0, z]}>
          <mesh position={[0, 0.15, 0]}>
            <cylinderGeometry args={[0.06, 0.06, 0.3, 12]} />
            <meshStandardMaterial color={C.deep} />
          </mesh>
          <mesh position={[0, 0.32, 0]}>
            <cylinderGeometry args={[0.42, 0.42, 0.06, 28]} />
            <meshStandardMaterial color={C.sage} roughness={0.5} />
          </mesh>
          <mesh position={[0, 0.5, 0]}>
            <boxGeometry args={[0.16, 0.3, 0.04]} />
            <meshStandardMaterial color={C.deep} />
          </mesh>
        </group>
      ))}
    </>
  );
}

function EngineLayer() {
  const core = useRef<THREE.Mesh>(null);
  const ring = useRef<THREE.Mesh>(null);
  useFrame((_, dt) => {
    if (core.current) core.current.rotation.y += dt * 0.8;
    if (ring.current) ring.current.rotation.z += dt * 0.5;
  });
  return (
    <>
      <mesh ref={core} position={[0, 0.7, 0]}>
        <octahedronGeometry args={[0.55]} />
        <meshStandardMaterial color={C.sage} roughness={0.35} metalness={0.2} />
      </mesh>
      <mesh ref={ring} position={[0, 0.7, 0]} rotation={[Math.PI / 2.4, 0, 0]}>
        <torusGeometry args={[0.95, 0.025, 8, 48]} />
        <meshStandardMaterial color={C.deep} />
      </mesh>
    </>
  );
}

function KitchenLayer() {
  const stations: { x: number; h: number; c: string }[] = [
    { x: -1.3, h: 0.45, c: C.deep },
    { x: 0, h: 0.3, c: C.sage },
    { x: 1.3, h: 0.55, c: C.deep },
  ];
  return (
    <>
      {stations.map((s) => (
        <group key={s.x} position={[s.x, 0, 0]}>
          <mesh position={[0, s.h / 2, 0]}>
            <boxGeometry args={[0.9, s.h, 0.9]} />
            <meshStandardMaterial color={s.c} roughness={0.55} />
          </mesh>
          <mesh position={[0, s.h + 0.04, 0]}>
            <boxGeometry args={[0.5, 0.05, 0.5]} />
            <meshStandardMaterial color={C.ivory} />
          </mesh>
        </group>
      ))}
    </>
  );
}

function Pulse({ x, z, offset }: { x: number; z: number; offset: number }) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (!ref.current) return;
    const p = (clock.elapsedTime * 0.45 + offset) % 1;
    // goes up for the first half (order), down for the second (status)
    const y = p < 0.5 ? -1.7 + p * 2 * 3.4 : 1.7 - (p - 0.5) * 2 * 3.4;
    ref.current.position.set(x, y, z);
  });
  return (
    <mesh ref={ref}>
      <sphereGeometry args={[0.075, 12, 12]} />
      <meshStandardMaterial color={C.deep} />
    </mesh>
  );
}

const PILLARS: [number, number][] = [
  [-1.7, -1.1],
  [1.7, -1.1],
  [-1.7, 1.1],
  [1.7, 1.1],
];

function StackScene({
  mode,
  active,
  onSelect,
}: {
  mode: Mode;
  active: number;
  onSelect: (i: number) => void;
}) {
  const root = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (root.current)
      root.current.rotation.y = -0.6 + Math.sin(clock.elapsedTime * 0.35) * 0.12;
  });

  return (
    <>
      <ambientLight intensity={0.9} />
      <directionalLight position={[5, 8, 4]} intensity={1.3} />
      <group ref={root}>
        {mode === "aligned" &&
          PILLARS.map(([x, z], i) => (
            <group key={i}>
              <Line
                points={[
                  [x, -1.7, z],
                  [x, 1.7, z],
                ]}
                color={C.sage2}
                lineWidth={1}
                dashed
                dashSize={0.12}
                gapSize={0.1}
              />
              <Pulse x={x} z={z} offset={i * 0.25} />
            </group>
          ))}
        <LayerSlab index={0} mode={mode} active={active === 0} onSelect={onSelect}>
          <TablesLayer />
        </LayerSlab>
        <LayerSlab index={1} mode={mode} active={active === 1} onSelect={onSelect}>
          <EngineLayer />
        </LayerSlab>
        <LayerSlab index={2} mode={mode} active={active === 2} onSelect={onSelect}>
          <KitchenLayer />
        </LayerSlab>
      </group>
    </>
  );
}

/* ------------------------------------------------------------------ */
/*  Small shared pieces                                                */
/* ------------------------------------------------------------------ */

// function PlayPause({
//   paused,
//   onToggle,
// }: {
//   paused: boolean;
//   onToggle: () => void;
// }) {
//   return (
//     <button type="button" className="sol-pp" onClick={onToggle}>
//       {paused ? <Play size={14} /> : <Pause size={14} />}
//       {paused ? "Paused" : "Auto-cycling"}
//     </button>
//   );
// }

/* ------------------------------------------------------------------ */
/*  Page                                                               */
/* ------------------------------------------------------------------ */

export default function Solution() {
  /* Hero */
  const [mode, setMode] = useState<Mode>("aligned");
  const [layer, setLayer, nextLayer] = useCycle(LAYERS.length);
  const [stageRef, stageVisible] = useInView<HTMLDivElement>();
  const [heroHover, setHeroHover] = useState(false);
  const [heroManual, setHeroManual] = useState(false);
  const heroPaused = heroHover || heroManual || !stageVisible;
  const ActiveLayerIcon = LAYERS[layer].icon;

  /* Problems */
  const [pIdx, setPIdx, nextP] = useCycle(PROBLEMS.length);
  const [pHover, setPHover] = useState(false);
  const [pManual] = useState(false);
  const pPaused = pHover || pManual;
  const problem = PROBLEMS[pIdx];

  /* Formats */
  const [fIdx, setFIdx, nextF] = useCycle(FORMATS.length);
  const [fHover, setFHover] = useState(false);
  const [fManual] = useState(false);
  const fPaused = fHover || fManual;
  const format = FORMATS[fIdx];

  return (
    <main className="sol-page">
      {/* ---------------- Hero ---------------- */}
      <section className="sol-hero">
        <div className="sol-wrap sol-hero-grid">
          <div className="sol-hero-copy">
            <span className="sol-eyebrow">Solutions</span>
            <h1>
              Most restaurant problems happen between the table and the
              kitchen.
            </h1>
            <p className="sol-lead">
              Orders get delayed, menus go stale and bills take too long because
              each part of the restaurant works on its own. SCANZA connects
              them in one flow.
            </p>

            <div className="sol-toggle" role="group" aria-label="Restaurant view">
              <button
                type="button"
                className={mode === "chaos" ? "on" : ""}
                aria-pressed={mode === "chaos"}
                onClick={() => setMode("chaos")}
              >
                Disconnected layers
              </button>
              <button
                type="button"
                className={mode === "aligned" ? "on" : ""}
                aria-pressed={mode === "aligned"}
                onClick={() => setMode("aligned")}
              >
                Aligned with SCANZA
              </button>
            </div>

            <div className="sol-actions">
              <a href="#problems" className="sol-btn sol-btn-solid">
                See the problems we solve
              </a>
              <Link to="/platform" className="sol-btn sol-btn-ghost">
                Explore the platform
              </Link>
            </div>
          </div>

          <div
            className="sol-stage"
            ref={stageRef}
            onMouseEnter={() => setHeroHover(true)}
            onMouseLeave={() => setHeroHover(false)}
          >
            <div className="sol-canvas">
              <Canvas
                dpr={[1, 1.75]}
                camera={{ position: [6.5, 3.6, 7.5], fov: 32 }}
                frameloop={stageVisible ? "always" : "never"}
                onPointerMissed={() => undefined}
              >
                <StackScene mode={mode} active={layer} onSelect={setLayer} />
              </Canvas>
            </div>

            <div className="sol-layer-list">
              {LAYERS.map((l, i) => {
                const Icon = l.icon;
                return (
                  <button
                    key={l.title}
                    type="button"
                    className={`sol-layer-chip ${i === layer ? "on" : ""}`}
                    onClick={() => setLayer(i)}
                  >
                    <Icon size={14} />
                    {l.title}
                  </button>
                );
              })}
            </div>

            <div className="sol-caption">
              <AnimatePresence mode="wait">
                <motion.div
                  key={layer}
                  className="sol-caption-body"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.25 }}
                >
                  <span className="sol-caption-icon">
                    <ActiveLayerIcon size={18} />
                  </span>
                  <div>
                    <strong>{LAYERS[layer].title}</strong>
                    <p>{LAYERS[layer].caption}</p>
                  </div>
                </motion.div>
              </AnimatePresence>
              <div className="sol-bar">
                <i
                  key={`${layer}-${mode}`}
                  className="sol-fill"
                  style={{
                    animationDuration: `${HERO_MS}ms`,
                    animationPlayState: heroPaused ? "paused" : "running",
                  }}
                  onAnimationEnd={nextLayer}
                />
              </div>
            </div>
            <button
              type="button"
              className="sol-pp sol-pp-float"
              onClick={() => setHeroManual((v) => !v)}
            >
              {heroManual ? <Play size={14} /> : <Pause size={14} />}
              {heroManual ? "Paused" : "Auto-cycling"}
            </button>
          </div>
        </div>
      </section>

      {/* ---------------- Problem vs Solution ---------------- */}
      <section className="sol-section" id="problems">
        <div className="sol-wrap">
          <div className="sol-head">
            <h2>Four bottlenecks, and what changes with SCANZA</h2>
            <p>
              Pick a problem to see how the day-to-day looks before and after.
              These are typical situations; every restaurant is different.
            </p>
          </div>

          <div
            className="sol-problem"
            onMouseEnter={() => setPHover(true)}
            onMouseLeave={() => setPHover(false)}
          >
            <div className="sol-tabs" role="tablist">
              {PROBLEMS.map((p, i) => {
                const Icon = p.icon;
                const on = i === pIdx;
                return (
                  <button
                    key={p.tab}
                    type="button"
                    role="tab"
                    aria-selected={on}
                    className={`sol-tab ${on ? "on" : ""}`}
                    onClick={() => setPIdx(i)}
                  >
                    <Icon size={16} />
                    <span>{p.tab}</span>
                    {on && (
                      <i
                        key={`p-${pIdx}`}
                        className="sol-tab-fill"
                        style={{
                          animationDuration: `${PROBLEM_MS}ms`,
                          animationPlayState: pPaused ? "paused" : "running",
                        }}
                        onAnimationEnd={nextP}
                      />
                    )}
                  </button>
                );
              })}
              {/* <PlayPause paused={pManual} onToggle={() => setPManual((v) => !v)} /> */}
            </div>

            <AnimatePresence mode="wait">
              <motion.div
                key={pIdx}
                className="sol-compare"
                initial={{ opacity: 0, y: 14, scale: 0.985 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -10, scale: 0.985 }}
                transition={{ duration: 0.3 }}
              >
                <h3>{problem.title}</h3>
                <div className="sol-compare-grid">
                  <div className="sol-side sol-side-bad">
                    <div className="sol-side-head">
                      <span>Without SCANZA</span>
                      <b>{problem.badStat}</b>
                    </div>
                    {problem.bad.map((s, i) => (
                      <motion.div
                        key={s}
                        className="sol-step-chip bad"
                        initial={{ opacity: 0, x: -10 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: 0.08 * i + 0.1 }}
                      >
                        <X size={14} />
                        {s}
                      </motion.div>
                    ))}
                  </div>
                  <div className="sol-side sol-side-good">
                    <div className="sol-side-head">
                      <span>With SCANZA</span>
                      <b>{problem.goodStat}</b>
                    </div>
                    {problem.good.map((s, i) => (
                      <motion.div
                        key={s}
                        className="sol-step-chip good"
                        initial={{ opacity: 0, x: 10 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: 0.08 * i + 0.2 }}
                      >
                        <Check size={14} />
                        {s}
                      </motion.div>
                    ))}
                  </div>
                </div>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </section>

      {/* ---------------- Formats ---------------- */}
      <section className="sol-section sol-section-alt" id="formats">
        <div className="sol-wrap">
          <div className="sol-head">
            <h2>Built for every format</h2>
            <p>
              A cafe needs speed, a dining room needs coordination, a group
              needs one view. SCANZA adapts to each.
            </p>
          </div>

          <div
            className="sol-formats"
            onMouseEnter={() => setFHover(true)}
            onMouseLeave={() => setFHover(false)}
          >
            <div className="sol-fmt-list" role="tablist">
              {FORMATS.map((f, i) => {
                const Icon = f.icon;
                const on = i === fIdx;
                return (
                  <button
                    key={f.tab}
                    type="button"
                    role="tab"
                    aria-selected={on}
                    className={`sol-fmt ${on ? "on" : ""}`}
                    onClick={() => setFIdx(i)}
                  >
                    <span className="sol-fmt-icon">
                      <Icon size={18} />
                    </span>
                    <span className="sol-fmt-text">
                      <strong>{f.tab}</strong>
                      <small>{f.hint}</small>
                    </span>
                    {on && (
                      <i
                        key={`f-${fIdx}`}
                        className="sol-fmt-fill"
                        style={{
                          animationDuration: `${FORMAT_MS}ms`,
                          animationPlayState: fPaused ? "paused" : "running",
                        }}
                        onAnimationEnd={nextF}
                      />
                    )}
                  </button>
                );
              })}
              {/* <PlayPause paused={fManual} onToggle={() => setFManual((v) => !v)} /> */}
            </div>

            <div className="sol-format-card">
              <AnimatePresence mode="wait">
                <motion.div
                  key={fIdx}
                  className="sol-format-inner"
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.3 }}
                >
                  <div className="sol-format-text">
                    <div className="sol-pair">
                      <span>The problem</span>
                      <p>{format.problem}</p>
                    </div>
                    <div className="sol-pair">
                      <span>With SCANZA</span>
                      <p>{format.solution}</p>
                    </div>
                    <div className="sol-pills">
                      {format.modules.map((m) => (
                        <em key={m}>{m}</em>
                      ))}
                    </div>
                  </div>

                  <div className="sol-mock-wrap">
                    <div className="sol-mock-window">
                      <div className="sol-mock-top">
                        <i />
                        <i />
                        <i />
                        <span>{format.window}</span>
                      </div>
                      {format.rows.map((r, i) => (
                        <motion.div
                          key={r.a}
                          className="sol-mock-row"
                          initial={{ opacity: 0, x: 12 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ delay: 0.1 + i * 0.09 }}
                        >
                          <span>{r.a}</span>
                          <b className={`tone-${r.tone}`}>{r.b}</b>
                        </motion.div>
                      ))}
                      <div className="sol-mock-foot">
                        <Clock size={12} /> Updated live
                      </div>
                    </div>
                  </div>
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </div>
      </section>

      {/* ---------------- CTA ---------------- */}
      <section className="sol-section" id="sol-cta">
        <div className="sol-wrap">
          <div className="sol-cta">
            <div className="sol-ring" aria-hidden="true" />
            <h2>See how SCANZA fits your restaurant</h2>
            <p>
              Tell us how your tables, kitchen and billing work today. We will
              show you what a connected setup would look like.
            </p>
            <div className="sol-actions sol-actions-center">
              <Link to="/platform" className="sol-btn sol-btn-light">
                Explore the Platform
                <ArrowRight size={16} />
              </Link>
              {/* Replace with the /book-demo route once that page exists */}
              <a
                href="mailto:hello@scanza.com?subject=Book%20a%20SCANZA%20demo"
                className="sol-btn sol-btn-outline"
              >
                Book a demo
              </a>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}