import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { Link } from "react-router-dom";
import { buildTableQrPath } from "../services/qrService";
import { AnimatePresence, motion } from "framer-motion";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Edges, Line } from "@react-three/drei";
import * as THREE from "three";
import {
  ArrowRight,
  Bell,
  Building2,
  Check,
  ChefHat,
  ClipboardList,
  Clock,
  Database,
  GitBranch,
  LayoutDashboard,
  LayoutGrid,
  Monitor,
  Plug,
  QrCode,
  Rocket,
  Smartphone,
  Store,
  UtensilsCrossed,
  Users,
  Layers,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import "./Howitworks.css";

/* ================================================================== */
/*  Data                                                               */
/* ================================================================== */

type Vec3 = [number, number, number];

interface Step {
  title: string;
  short: string;
  icon: LucideIcon;
  points: string[];
}

const STEPS: Step[] = [
  {
    title: "Register your restaurant",
    short: "Register",
    icon: Store,
    points: [
      "Create your SCANZA account and restaurant profile",
      "Add your name, address, contact and basic details",
      "Invite the owner or manager who will run the dashboard",
    ],
  },
  {
    title: "Choose your branches",
    short: "Branches",
    icon: GitBranch,
    points: [
      "Start with one branch or add as many as you operate",
      "Every branch sits under one account, so you manage them in one place",
      "Each branch can keep its own menu, hours and team",
    ],
  },
  {
    title: "Describe your floor",
    short: "Floor setup",
    icon: LayoutGrid,
    points: [
      "Tell us how many tables, kitchens and waiters each branch has",
      "Group tables into areas such as indoor, terrace or family section",
      "Give staff roles so each person sees only what they need",
    ],
  },
  {
    title: "Get your QR codes",
    short: "QR codes",
    icon: QrCode,
    points: [
      "SCANZA generates one unique QR code for every table",
      "Each code carries the branch and table, so orders arrive labelled",
      "Print them as table stands, or reprint any single table later",
    ],
  },
  {
    title: "Connect everything",
    short: "Connect",
    icon: Plug,
    points: [
      "QR codes, database, kitchen display and dashboard are linked for you",
      "Kitchen staff sign in on a screen and start receiving tickets",
      "Owners and managers see live activity from any device",
    ],
  },
  {
    title: "Go live",
    short: "Go live",
    icon: Rocket,
    points: [
      "Place a test order from a table QR and watch it reach the kitchen",
      "Put the QR stands on your tables",
      "Guests scan, order and your team serves, with every step tracked",
    ],
  },
];

interface Cfg {
  branches: number;
  tables: number;
  kitchens: number;
  waiters: number;
}

const PRESETS: { name: string; cfg: Cfg }[] = [
  { name: "Single cafe", cfg: { branches: 1, tables: 8, kitchens: 1, waiters: 2 } },
  { name: "Dining room", cfg: { branches: 1, tables: 16, kitchens: 2, waiters: 6 } },
  { name: "Restaurant group", cfg: { branches: 5, tables: 14, kitchens: 2, waiters: 6 } },
];

interface ArchNode {
  title: string;
  icon: LucideIcon;
  text: string;
}

const ARCH: ArchNode[] = [
  {
    title: "Guest phone",
    icon: Smartphone,
    text: "The guest scans the table QR. The menu opens in the phone's browser, already tied to that table. Nothing to install.",
  },
  {
    title: "SCANZA Sync Engine",
    icon: Layers,
    text: "The order is checked and tagged with its branch and table, then sent to the right kitchen straight away.",
  },
  {
    title: "Database",
    icon: Database,
    text: "Your restaurant details, menu, tables, orders and history are stored in one place, so every screen shows the same facts.",
  },
  {
    title: "Kitchen display",
    icon: Monitor,
    text: "A ticket appears on the kitchen screen with its table, items and a running timer. Staff move it from new to ready.",
  },
  {
    title: "Dashboard",
    icon: LayoutDashboard,
    text: "Owners and managers see live orders and activity, and can change the menu without reprinting anything.",
  },
];

const KDS_FEATURES: { icon: LucideIcon; title: string; text: string }[] = [
  { icon: ClipboardList, title: "Live ticket queue", text: "New orders appear the moment a guest confirms them." },
  { icon: Clock, title: "Preparation timers", text: "See how long each order has been waiting." },
  { icon: ChefHat, title: "One screen per kitchen", text: "Orders go to the kitchen that makes them." },
  { icon: Bell, title: "Ready alerts", text: "Floor staff know when a dish is ready to serve." },
];

const BRING = [
  "Restaurant name, address and contact details",
  "Your menu with prices, and photos if you have them",
  "Number of branches, tables, kitchens and waiters",
  "A tablet or screen with a browser for each kitchen",
  "A way to print and place the QR stands",
];

const SETUP = [
  "Your restaurant account and branch structure",
  "A unique, labelled QR code for every table",
  "The link between QR codes, database, kitchen display and dashboard",
  "Staff logins with roles for owners, managers, kitchen and floor",
  "A test order, so you see it work before guests do",
];

const HERO_MS = 4600;
const ARCH_MS = 4800;

const C = {
  ivory: "#FFFFFF",
  sage: "#435755",
  sage2: "#EF8478",
  deep: "#006159",
  mint: "#EDF6F5",
};

/* ================================================================== */
/*  Hooks & small helpers                                              */
/* ================================================================== */

function useInView<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [vis, setVis] = useState(false);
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

/** Looping index. The progress bar's CSS animation ends -> next(). */
function useCycle(length: number) {
  const [index, setIndex] = useState(0);
  const next = () => setIndex((i) => (i + 1) % length);
  return [index, setIndex, next] as const;
}

/** Mounts the WebGL canvas only after it first scrolls into view,
 *  and pauses rendering whenever it is off-screen. */
function SceneFrame({
  children,
  position,
  fov = 32,
  className = "",
  onHover,
}: {
  children: ReactNode;
  position: Vec3;
  fov?: number;
  className?: string;
  onHover?: (h: boolean) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [vis, setVis] = useState(false);
  const [seen, setSeen] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        setVis(entry.isIntersecting);
        if (entry.isIntersecting) setSeen(true);
      },
      { threshold: 0.05 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className={`hw-canvas ${className}`}
      onMouseEnter={() => onHover?.(true)}
      onMouseLeave={() => onHover?.(false)}
    >
      {seen && (
        <Canvas
          dpr={[1, 1.6]}
          camera={{ position, fov }}
          frameloop={vis ? "always" : "never"}
        >
          <ambientLight intensity={0.95} />
          <directionalLight position={[5, 8, 5]} intensity={1.3} />
          {children}
        </Canvas>
      )}
    </div>
  );
}

/** Shrinks a scene on narrow screens so nothing is cropped. */
function Fit({ aspect, children }: { aspect: number; children: ReactNode }) {
  const size = useThree((s) => s.size);
  const s = Math.min(1, size.width / size.height / aspect);
  return <group scale={s}>{children}</group>;
}

const EASE = [0.22, 1, 0.36, 1] as const;

/** Soft pointer parallax: the model leans slightly toward the cursor. */
function Tilt({ amount = 0.12, children }: { amount?: number; children: ReactNode }) {
  const r = useRef<THREE.Group>(null);
  useFrame(({ pointer }, dt) => {
    const g = r.current;
    if (!g) return;
    const k = 1 - Math.exp(-dt * 3);
    g.rotation.y += (pointer.x * amount - g.rotation.y) * k;
    g.rotation.x += (-pointer.y * amount * 0.5 - g.rotation.x) * k;
  });
  return <group ref={r}>{children}</group>;
}

/** Material whose colour glides to its target instead of snapping. */
function LerpMat({ color }: { color: string }) {
  const m = useRef<THREE.MeshStandardMaterial>(null);
  const target = useMemo(() => new THREE.Color(), []);
  useFrame((_, dt) => {
    m.current?.color.lerp(target.set(color), 1 - Math.exp(-dt * 8));
  });
  return <meshStandardMaterial ref={m} color={color} roughness={0.6} />;
}

/** One calm reveal when a block first scrolls into view. */
function Reveal({ children, className, delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-80px" }}
      transition={{ duration: 0.6, ease: EASE, delay }}
    >
      {children}
    </motion.div>
  );
}

/** Scales a group in from nothing when it first appears. */
function Pop({ position, children }: { position: Vec3; children: ReactNode }) {
  const r = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    const g = r.current;
    if (!g) return;
    const n = g.scale.x + (1 - g.scale.x) * (1 - Math.exp(-dt * 6));
    g.scale.setScalar(n);
  });
  return (
    <group ref={r} position={position} scale={0.001}>
      {children}
    </group>
  );
}

function Pulse({ from, to, offset, speed = 0.4 }: { from: Vec3; to: Vec3; offset: number; speed?: number }) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    const m = ref.current;
    if (!m) return;
    const raw = (clock.elapsedTime * speed + offset) % 1;
    const p = raw * raw * (3 - 2 * raw);
    m.position.set(
      from[0] + (to[0] - from[0]) * p,
      from[1] + (to[1] - from[1]) * p,
      from[2] + (to[2] - from[2]) * p
    );
  });
  return (
    <mesh ref={ref}>
      <sphereGeometry args={[0.07, 12, 12]} />
      <meshStandardMaterial color={C.deep} />
    </mesh>
  );
}

function Mat({ color, rough = 0.6 }: { color: string; rough?: number }) {
  return <meshStandardMaterial color={color} roughness={rough} />;
}

/* ================================================================== */
/*  Scene 1 — Hero: the six-step staircase (solid isometric blocks)    */
/* ================================================================== */

const STEP_POS: Vec3[] = Array.from({ length: 6 }, (_, i) => [
  -2.5 + i,
  -1.0 + i * 0.5,
  1.2 - i * 0.55,
]);

function StepProp({ i }: { i: number }) {
  switch (i) {
    case 0:
      return (
        <group>
          <mesh position={[0, 0.22, 0]}>
            <boxGeometry args={[0.6, 0.44, 0.5]} />
            <Mat color={C.deep} />
          </mesh>
          <mesh position={[0, 0.5, 0]}>
            <boxGeometry args={[0.74, 0.1, 0.62]} />
            <Mat color={C.sage} />
          </mesh>
        </group>
      );
    case 1:
      return (
        <group>
          {[-0.3, 0, 0.3].map((x, k) => (
            <mesh key={k} position={[x, 0.15 + k * 0.07, 0]}>
              <boxGeometry args={[0.24, 0.3 + k * 0.14, 0.3]} />
              <Mat color={k === 1 ? C.sage : C.deep} />
            </mesh>
          ))}
        </group>
      );
    case 2:
      return (
        <group>
          <mesh position={[0, 0.2, 0]}>
            <cylinderGeometry args={[0.05, 0.05, 0.3, 10]} />
            <Mat color={C.deep} />
          </mesh>
          <mesh position={[0, 0.37, 0]}>
            <cylinderGeometry args={[0.36, 0.36, 0.06, 24]} />
            <Mat color={C.sage} />
          </mesh>
        </group>
      );
    case 3:
      return (
        <group>
          <mesh position={[0, 0.03, 0]}>
            <boxGeometry args={[0.7, 0.05, 0.7]} />
            <Mat color={C.deep} />
          </mesh>
          {[-0.2, 0, 0.2].flatMap((x) =>
            [-0.2, 0, 0.2].map((z) =>
              (x + z) % 0.4 === 0 || x === 0 ? (
                <mesh key={`${x}${z}`} position={[x, 0.08, z]}>
                  <boxGeometry args={[0.13, 0.06, 0.13]} />
                  <Mat color={C.ivory} />
                </mesh>
              ) : null
            )
          )}
        </group>
      );
    case 4:
      return (
        <mesh position={[0, 0.4, 0]}>
          <octahedronGeometry args={[0.38]} />
          <Mat color={C.sage} rough={0.35} />
        </mesh>
      );
    default:
      return (
        <group>
          <mesh position={[0, 0.4, 0]}>
            <cylinderGeometry args={[0.025, 0.025, 0.8, 8]} />
            <Mat color={C.deep} />
          </mesh>
          <mesh position={[0.2, 0.68, 0]}>
            <boxGeometry args={[0.38, 0.24, 0.03]} />
            <Mat color={C.sage} />
          </mesh>
        </group>
      );
  }
}

function Stairs({ active, onSelect }: { active: number; onSelect: (i: number) => void }) {
  const orb = useRef<THREE.Mesh>(null);

  useFrame((_, dt) => {
    const o = orb.current;
    if (o) {
      const k = 1 - Math.exp(-dt * 3);
      const p = STEP_POS[active];
      o.position.x += (p[0] - o.position.x) * k;
      o.position.z += (p[2] - o.position.z) * k;
      o.position.y += (p[1] + 1.25 - o.position.y) * k;
    }
  });

  return (
    <Fit aspect={1.3}>
      <group rotation={[0, -0.4, 0]}>
        <Tilt>
        {STEP_POS.map((p, i) => (
          <group
            key={i}
            position={[p[0], 0, p[2]]}
            onClick={(e) => {
              e.stopPropagation();
              onSelect(i);
            }}
          >
            <mesh position={[0, (p[1] - 2.2) / 2, 0]}>
              <boxGeometry args={[1.1, p[1] + 2.2, 1.1]} />
              <LerpMat color={i === active ? C.sage2 : i < active ? C.sage : C.ivory} />
            </mesh>
            <group position={[0, p[1], 0]}>
              <StepProp i={i} />
            </group>
          </group>
        ))}
        <mesh ref={orb} position={[STEP_POS[0][0], STEP_POS[0][1] + 1.25, STEP_POS[0][2]]}>
          <sphereGeometry args={[0.17, 20, 20]} />
          <meshStandardMaterial color={C.deep} emissive={C.sage} emissiveIntensity={0.4} />
        </mesh>
        </Tilt>
      </group>
    </Fit>
  );
}

/* ================================================================== */
/*  Scene 2 — Setup studio: round floor-plan diorama                   */
/* ================================================================== */

function layoutTables(n: number) {
  const cols = Math.min(6, Math.ceil(Math.sqrt(n * 1.5)));
  const rows = Math.ceil(n / cols);
  const w = 4.6;
  const d = 2.7;
  const dx = w / cols;
  const dz = d / rows;
  const radius = Math.min(0.34, dx * 0.32, dz * 0.32);
  const pts: Vec3[] = Array.from({ length: n }, (_, i) => [
    -w / 2 + dx * ((i % cols) + 0.5),
    0,
    -0.1 + dz * (Math.floor(i / cols) + 0.5),
  ]);
  return { pts, radius };
}

function Waiter({ index }: { index: number }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const g = ref.current;
    if (!g) return;
    const t = clock.elapsedTime * (0.35 + (index % 3) * 0.08) + index * 1.7;
    g.position.x = Math.sin(t) * 2.3;
    g.position.z = -1.25 + (index % 3) * 0.22;
  });
  return (
    <group ref={ref} position={[0, 0.12, -1.25]}>
      <mesh position={[0, 0.15, 0]}>
        <cylinderGeometry args={[0.07, 0.1, 0.3, 10]} />
        <Mat color={C.sage2} />
      </mesh>
      <mesh position={[0, 0.36, 0]}>
        <sphereGeometry args={[0.08, 12, 12]} />
        <Mat color={C.deep} />
      </mesh>
    </group>
  );
}

function StudioScene({ cfg }: { cfg: Cfg }) {
  const { pts, radius } = useMemo(() => layoutTables(cfg.tables), [cfg.tables]);
  const kitchens = useMemo(
    () =>
      Array.from({ length: cfg.kitchens }, (_, i): Vec3 => [
        cfg.kitchens === 1 ? 0 : -2.2 + (i * 4.4) / (cfg.kitchens - 1),
        0,
        -2.35,
      ]),
    [cfg.kitchens]
  );
  const satellites = useMemo(() => {
    const n = cfg.branches - 1;
    return Array.from({ length: n }, (_, i): Vec3 => {
      const a = ((200 + 140 * (n === 1 ? 0.5 : i / (n - 1))) * Math.PI) / 180;
      return [Math.cos(a) * 5.7, 0, Math.sin(a) * 5.7];
    });
  }, [cfg.branches]);

  return (
    <Fit aspect={1.25}>
      <group rotation={[0, -0.25, 0]}>
        <Tilt amount={0.1}>
        {/* main branch plinth */}
        <mesh position={[0, -0.125, 0]}>
          <cylinderGeometry args={[3.9, 3.9, 0.25, 64]} />
          <Mat color={C.ivory} />
        </mesh>
        <mesh position={[0, 0.005, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[3.7, 0.018, 6, 80]} />
          <Mat color={C.sage2} />
        </mesh>

        {kitchens.map((p, i) => (
          <Pop key={`k${i}`} position={p}>
            <mesh position={[0, 0.25, 0]}>
              <boxGeometry args={[1.1, 0.5, 0.8]} />
              <Mat color={C.deep} />
            </mesh>
            <mesh position={[0, 0.54, 0]}>
              <boxGeometry args={[1.2, 0.07, 0.9]} />
              <Mat color={C.sage} />
            </mesh>
          </Pop>
        ))}

        {pts.map((p, i) => (
          <Pop key={`t${i}`} position={p}>
            <mesh position={[0, 0.14, 0]}>
              <cylinderGeometry args={[0.05, 0.05, 0.28, 10]} />
              <Mat color={C.deep} />
            </mesh>
            <mesh position={[0, 0.3, 0]}>
              <cylinderGeometry args={[radius, radius, 0.06, 24]} />
              <Mat color={C.sage} />
            </mesh>
            <mesh position={[0, 0.42, 0]}>
              <boxGeometry args={[0.1, 0.18, 0.03]} />
              <Mat color={C.deep} />
            </mesh>
          </Pop>
        ))}

        {Array.from({ length: cfg.waiters }, (_, i) => (
          <Waiter key={`w${i}`} index={i} />
        ))}

        {satellites.map((p, i) => (
          <group key={`b${i}`}>
            <Pop position={p}>
              <mesh position={[0, -0.05, 0]}>
                <cylinderGeometry args={[0.75, 0.75, 0.1, 28]} />
                <Mat color={C.ivory} />
              </mesh>
              <mesh position={[0, 0.3, 0]}>
                <boxGeometry args={[0.6, 0.55, 0.6]} />
                <Mat color={C.deep} />
              </mesh>
              <mesh position={[0, 0.62, 0]}>
                <boxGeometry args={[0.74, 0.08, 0.74]} />
                <Mat color={C.sage} />
              </mesh>
            </Pop>
            <Line
              points={[[0, 0.1, -2.6], p]}
              color={C.sage2}
              lineWidth={1}
              dashed
              dashSize={0.14}
              gapSize={0.12}
            />
            <Pulse from={[0, 0.1, -2.6]} to={[p[0], 0.2, p[2]]} offset={i * 0.17} />
          </group>
        ))}
        </Tilt>
      </group>
    </Fit>
  );
}

/* ================================================================== */
/*  Scene 3 — QR carousel: floating printed cards                      */
/* ================================================================== */

function makeQrTexture(n: number) {
  const W = 256;
  const H = 320;
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const g = cv.getContext("2d");
  if (!g) return new THREE.CanvasTexture(cv);
  g.fillStyle = C.ivory;
  g.fillRect(0, 0, W, H);
  const N = 21;
  const cell = 11;
  const ox = (W - N * cell) / 2;
  const oy = 14;
  let seed = n * 9301 + 49297;
  const rnd = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
  g.fillStyle = C.deep;
  const inFinder = (x: number, y: number) =>
    (x < 8 && y < 8) || (x > N - 9 && y < 8) || (x < 8 && y > N - 9);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++)
      if (!inFinder(x, y) && rnd() > 0.52) g.fillRect(ox + x * cell, oy + y * cell, cell, cell);
  const finder = (fx: number, fy: number) => {
    g.fillStyle = C.deep;
    g.fillRect(ox + fx * cell, oy + fy * cell, 7 * cell, 7 * cell);
    g.fillStyle = C.ivory;
    g.fillRect(ox + (fx + 1) * cell, oy + (fy + 1) * cell, 5 * cell, 5 * cell);
    g.fillStyle = C.deep;
    g.fillRect(ox + (fx + 2) * cell, oy + (fy + 2) * cell, 3 * cell, 3 * cell);
  };
  finder(0, 0);
  finder(N - 7, 0);
  finder(0, N - 7);
  g.fillStyle = C.deep;
  g.font = "700 30px Inter, Arial, sans-serif";
  g.textAlign = "center";
  g.fillText(`Table ${n}`, W / 2, H - 28);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function QrScene({ count }: { count: number }) {
  const ring = useRef<THREE.Group>(null);
  const beam = useRef<THREE.Mesh>(null);
  const textures = useMemo(() => Array.from({ length: 8 }, (_, i) => makeQrTexture(i + 1)), []);
  const n = Math.min(8, Math.max(3, count));

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (ring.current) ring.current.rotation.y = t * 0.16;
    if (beam.current) beam.current.position.y = Math.sin(t * 1.4) * 0.9;
  });

  return (
    <Fit aspect={1.2}>
      <group rotation={[0.12, 0, 0]}>
        <mesh position={[0, -1.35, 0]}>
          <cylinderGeometry args={[3.3, 3.3, 0.05, 64]} />
          <meshStandardMaterial color={C.sage2} transparent opacity={0.3} />
        </mesh>
        <group ref={ring}>
          {Array.from({ length: n }, (_, i) => {
            const a = (i / n) * Math.PI * 2;
            return (
              <group key={i} position={[Math.sin(a) * 2.6, 0, Math.cos(a) * 2.6]} rotation={[0, a, 0]}>
                <mesh>
                  <boxGeometry args={[1.5, 1.95, 0.06]} />
                  <Mat color={C.ivory} rough={0.5} />
                </mesh>
                <mesh position={[0, 0, 0.034]}>
                  <planeGeometry args={[1.38, 1.725]} />
                  <meshBasicMaterial map={textures[i]} />
                </mesh>
              </group>
            );
          })}
        </group>
        <mesh ref={beam} position={[0, 0, 3.1]}>
          <boxGeometry args={[2.4, 0.05, 0.02]} />
          <meshBasicMaterial color={C.mint} transparent opacity={0.85} />
        </mesh>
      </group>
    </Fit>
  );
}

/* ================================================================== */
/*  Scene 4 — Architecture: blueprint-glass node graph                 */
/* ================================================================== */

const NODE_POS: Vec3[] = [
  [-4, 0.3, 0.3],
  [-1.4, 0, 0],
  [1.5, -1.45, -0.4],
  [1.9, 1.4, 0.3],
  [4.3, 0, -0.3],
];
const LINKS: [number, number][] = [
  [0, 1],
  [1, 2],
  [1, 3],
  [1, 4],
];

function Glass({ active }: { active: boolean }) {
  return (
    <meshStandardMaterial
      color={active ? C.sage : C.sage2}
      transparent
      opacity={active ? 0.9 : 0.4}
      roughness={0.4}
    />
  );
}

function FloatNode({ pos, active, children }: { pos: Vec3; active: boolean; children: ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    const g = ref.current;
    if (!g) return;
    const s = g.scale.x + ((active ? 1.2 : 1) - g.scale.x) * (1 - Math.exp(-dt * 6));
    g.scale.setScalar(s);
  });
  return (
    <group ref={ref} position={pos}>
      {children}
    </group>
  );
}

function ArchScene({ active }: { active: number }) {
  const spin = useRef<THREE.Mesh>(null);
  useFrame((_, dt) => {
    if (spin.current) spin.current.rotation.y += dt * 0.3;
  });
  const on = (i: number) => active === i;

  return (
    <Fit aspect={1.85}>
      <Tilt amount={0.16}>
        {LINKS.map(([a, b], i) => (
          <group key={i}>
            <Line points={[NODE_POS[a], NODE_POS[b]]} color={C.sage2} lineWidth={1} dashed dashSize={0.14} gapSize={0.1} />
            <Pulse from={NODE_POS[a]} to={NODE_POS[b]} offset={i * 0.22} speed={0.35} />
          </group>
        ))}

        <FloatNode pos={NODE_POS[0]} active={on(0)}>
          <mesh>
            <boxGeometry args={[0.65, 1.2, 0.1]} />
            <Glass active={on(0)} />
            <Edges color={C.deep} />
          </mesh>
        </FloatNode>

        <FloatNode pos={NODE_POS[1]} active={on(1)}>
          <mesh ref={spin}>
            <octahedronGeometry args={[0.8]} />
            <Glass active={on(1)} />
            <Edges color={C.deep} />
          </mesh>
        </FloatNode>

        <FloatNode pos={NODE_POS[2]} active={on(2)}>
          {[0, 1, 2].map((k) => (
            <mesh key={k} position={[0, (k - 1) * 0.34, 0]}>
              <cylinderGeometry args={[0.6, 0.6, 0.24, 32]} />
              <Glass active={on(2)} />
              <Edges color={C.deep} />
            </mesh>
          ))}
        </FloatNode>

        <FloatNode pos={NODE_POS[3]} active={on(3)}>
          <mesh>
            <boxGeometry args={[1.6, 1, 0.1]} />
            <Glass active={on(3)} />
            <Edges color={C.deep} />
          </mesh>
          {[-0.45, 0, 0.45].map((x, k) => (
            <mesh key={k} position={[x, 0, 0.08]}>
              <boxGeometry args={[0.4, 0.6, 0.04]} />
              <Mat color={k === 1 ? C.deep : C.ivory} />
            </mesh>
          ))}
        </FloatNode>

        <FloatNode pos={NODE_POS[4]} active={on(4)}>
          <mesh>
            <boxGeometry args={[1.8, 1.2, 0.1]} />
            <Glass active={on(4)} />
            <Edges color={C.deep} />
          </mesh>
          {[-0.5, -0.15, 0.2, 0.55].map((x, k) => (
            <mesh key={k} position={[x, -0.3 + (k % 3) * 0.12, 0.08]}>
              <boxGeometry args={[0.22, 0.3 + (k % 3) * 0.24, 0.04]} />
              <Mat color={C.deep} />
            </mesh>
          ))}
        </FloatNode>
      </Tilt>
    </Fit>
  );
}

/* ================================================================== */
/*  Scene 5 — Kitchen display: tilted screen with moving tickets       */
/* ================================================================== */

const LANE_X = [-2, 0, 2];
const LANE_COL = [C.ivory, C.sage2, C.mint];

function Ticket({ i }: { i: number }) {
  const g = useRef<THREE.Group>(null);
  const body = useRef<THREE.MeshStandardMaterial>(null);
  const timer = useRef<THREE.Group>(null);
  const y = 0.6 - (i % 3) * 0.8;
  const tint = useMemo(() => new THREE.Color(), []);

  useFrame(({ clock }, dt) => {
    const grp = g.current;
    if (!grp) return;
    const phase = (clock.elapsedTime * 0.28 + i * 0.5) % 3;
    const col = Math.floor(phase);
    const frac = phase - col;
    if (col === 0 && frac < 0.2) grp.position.x = LANE_X[0];
    else grp.position.x += (LANE_X[col] - grp.position.x) * (1 - Math.exp(-dt * 7));
    let s = 1;
    if (col === 2 && frac > 0.85) s = (1 - frac) / 0.15;
    if (col === 0 && frac < 0.15) s = frac / 0.15;
    grp.scale.setScalar(Math.max(0.001, s));
    body.current?.color.lerp(tint.set(LANE_COL[col]), 1 - Math.exp(-dt * 10));
    if (timer.current) timer.current.scale.x = Math.max(0.03, frac);
  });

  return (
    <group ref={g} position={[LANE_X[0], y, 0.14]}>
      <mesh>
        <boxGeometry args={[1.5, 0.62, 0.07]} />
        <meshStandardMaterial ref={body} color={C.ivory} roughness={0.55} />
      </mesh>
      <mesh position={[-0.2, 0.12, 0.045]}>
        <boxGeometry args={[0.8, 0.06, 0.01]} />
        <Mat color={C.deep} />
      </mesh>
      <mesh position={[-0.3, -0.02, 0.045]}>
        <boxGeometry args={[0.6, 0.05, 0.01]} />
        <Mat color={C.sage} />
      </mesh>
      <group ref={timer} position={[-0.65, -0.22, 0.045]}>
        <mesh position={[0.65, 0, 0]}>
          <boxGeometry args={[1.3, 0.045, 0.01]} />
          <Mat color={C.deep} />
        </mesh>
      </group>
    </group>
  );
}

function KdsScene() {
  return (
    <Fit aspect={1.55}>
      <group rotation={[-0.1, -0.42, 0]}>
        <Tilt amount={0.1}>
        <group>
          <mesh>
            <boxGeometry args={[6.6, 3.7, 0.2]} />
            <Mat color={C.deep} />
          </mesh>
          <mesh position={[0, 0, 0.11]}>
            <planeGeometry args={[6.25, 3.35]} />
            <meshStandardMaterial color="#2B3E30" roughness={0.8} />
          </mesh>
          {LANE_X.map((x, k) => (
            <group key={k}>
              <mesh position={[x, 1.42, 0.12]}>
                <boxGeometry args={[1.8, 0.14, 0.02]} />
                <Mat color={LANE_COL[k]} />
              </mesh>
              {k > 0 && (
                <mesh position={[x - 1, -0.1, 0.12]}>
                  <boxGeometry args={[0.015, 2.8, 0.01]} />
                  <meshBasicMaterial color="#4B6350" />
                </mesh>
              )}
            </group>
          ))}
          {Array.from({ length: 6 }, (_, i) => (
            <Ticket key={i} i={i} />
          ))}
        </group>
        <mesh position={[0, -2.15, -0.1]}>
          <boxGeometry args={[1.2, 0.5, 0.3]} />
          <Mat color={C.sage} />
        </mesh>
        <mesh position={[0, -2.45, -0.05]}>
          <boxGeometry args={[2.4, 0.08, 0.9]} />
          <Mat color={C.deep} />
        </mesh>
        </Tilt>
      </group>
    </Fit>
  );
}

/* ================================================================== */
/*  Small UI pieces                                                    */
/* ================================================================== */

function Slider({
  icon: Icon,
  label,
  value,
  min,
  max,
  onChange,
}: {
  icon: LucideIcon;
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
}) {
  const style = { "--p": `${((value - min) / (max - min)) * 100}%` } as CSSProperties;
  return (
    <label className="hw-slider">
      <span className="hw-slider-top">
        <Icon size={16} />
        {label}
        <b>{value}</b>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        style={style}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}

/* ================================================================== */
/*  Page                                                               */
/* ================================================================== */

export default function HowItWorks() {
  /* Hero */
  const [step, setStep, nextStep] = useCycle(STEPS.length);
  const [heroHover, setHeroHover] = useState(false);
  const [heroVisRef, heroVis] = useInView<HTMLDivElement>();
  const heroPaused = heroHover || !heroVis;
  const cur = STEPS[step];

  /* Setup studio (shared with the QR section) */
  const [cfg, setCfg] = useState<Cfg>(PRESETS[1].cfg);
  const set = (k: keyof Cfg) => (v: number) => setCfg((c) => ({ ...c, [k]: v }));
  const totalQr = cfg.tables * cfg.branches;
  const totalKds = cfg.kitchens * cfg.branches;
  const totalStaff = cfg.waiters * cfg.branches;

  /* Architecture */
  const [node, setNode, nextNode] = useCycle(ARCH.length);
  const [archHover, setArchHover] = useState(false);
  const ArchIcon = ARCH[node].icon;

  return (
    <main className="hw-page">
      {/* ---------------- Hero ---------------- */}
      <section className="hw-hero">
        <div className="hw-wrap hw-hero-grid">
          <motion.div className="hw-hero-copy" initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease: EASE }}>
            <span className="hw-eyebrow">How it works</span>
            <h1>Set up once. Every table, branch and kitchen stays connected.</h1>
            <p className="hw-lead">
              Register your restaurant, tell us how it is laid out, and SCANZA
              generates your QR codes and links them to your database, kitchen
              display and dashboard.
            </p>
            <div className="hw-actions">
              <a href="#studio" className="hw-btn hw-btn-solid">
                Try the setup studio
              </a>
              <Link to="/platform" className="hw-btn hw-btn-ghost">
                See the platform
              </Link>
            </div>
          </motion.div>

          <motion.div className="hw-stage" ref={heroVisRef} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease: EASE, delay: 0.12 }}>
            <SceneFrame position={[6.5, 3.2, 7.5]} onHover={setHeroHover}>
              <Stairs active={step} onSelect={setStep} />
            </SceneFrame>

            <div className="hw-chips" role="tablist">
              {STEPS.map((s, i) => {
                const Icon = s.icon;
                return (
                  <button
                    key={s.short}
                    type="button"
                    role="tab"
                    aria-selected={i === step}
                    className={`hw-chip ${i === step ? "on" : ""} ${i < step ? "done" : ""}`}
                    onClick={() => setStep(i)}
                  >
                    <Icon size={14} />
                    <span>{s.short}</span>
                  </button>
                );
              })}
            </div>

            <div className="hw-caption" onMouseEnter={() => setHeroHover(true)} onMouseLeave={() => setHeroHover(false)}>
              <AnimatePresence mode="wait">
                <motion.div
                  key={step}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.35, ease: EASE }}
                >
                  <strong>
                    Step {step + 1}: {cur.title}
                  </strong>
                  <ul>
                    {cur.points.map((p) => (
                      <li key={p}>
                        <Check size={14} />
                        {p}
                      </li>
                    ))}
                  </ul>
                </motion.div>
              </AnimatePresence>
              <div className="hw-bar">
                <i
                  key={step}
                  className="hw-fill"
                  style={{
                    animationDuration: `${HERO_MS}ms`,
                    animationPlayState: heroPaused ? "paused" : "running",
                  }}
                  onAnimationEnd={nextStep}
                />
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* ---------------- Setup studio ---------------- */}
      <section className="hw-section" id="studio">
        <div className="hw-wrap">
          <Reveal className="hw-head">
            <h2>Describe your restaurant and watch it take shape</h2>
            <p>
              Move the sliders to match one branch. Branches, tables, kitchens
              and waiters appear in the model, and the totals update below.
            </p>
          </Reveal>

          <div className="hw-studio">
            <div className="hw-panel">
              <div className="hw-presets">
                {PRESETS.map((p) => (
                  <button key={p.name} type="button" onClick={() => setCfg(p.cfg)}>
                    {p.name}
                  </button>
                ))}
              </div>
              <Slider icon={Building2} label="Branches" value={cfg.branches} min={1} max={12} onChange={set("branches")} />
              <Slider icon={UtensilsCrossed} label="Tables per branch" value={cfg.tables} min={4} max={24} onChange={set("tables")} />
              <Slider icon={ChefHat} label="Kitchens per branch" value={cfg.kitchens} min={1} max={4} onChange={set("kitchens")} />
              <Slider icon={Users} label="Waiters per branch" value={cfg.waiters} min={1} max={12} onChange={set("waiters")} />
              <p className="hw-note">Illustration only. It assumes the same layout at every branch.</p>
            </div>

            <div className="hw-studio-view">
              <SceneFrame position={[0, 8, 11]} fov={34}>
                <StudioScene cfg={cfg} />
              </SceneFrame>
              <div className="hw-stats">
                <div>
                  <b>{totalQr}</b>
                  <span>QR codes</span>
                </div>
                <div>
                  <b>{totalKds}</b>
                  <span>Kitchen screens</span>
                </div>
                <div>
                  <b>{totalStaff}</b>
                  <span>Staff logins</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ---------------- QR codes ---------------- */}
      <section className="hw-section hw-section-tight" id="qr">
        <div className="hw-wrap">
          <div className="hw-dark">
            <div className="hw-dark-copy">
              <span className="hw-eyebrow hw-eyebrow-dark">QR codes</span>
              <h2>One code for every table</h2>
              <div className="hw-bignum">
                {totalQr}
                <small>QR codes for the setup above</small>
              </div>
              <ul className="hw-list">
                <li>
                  <Check size={16} />
                  Each code is unique and labelled with its branch and table
                </li>
                <li>
                  <Check size={16} />
                  Scanning opens the menu in the phone's browser, with no app
                </li>
                <li>
                  <Check size={16} />
                  Orders arrive in the kitchen already tagged with the table
                </li>
                <li>
                  <Check size={16} />
                  Reprint or replace a single table's code without touching the rest
                </li>
              </ul>
            </div>
            <SceneFrame position={[0, 1.2, 9]} fov={34} className="hw-canvas-dark">
              <QrScene count={cfg.tables} />
            </SceneFrame>
          </div>
        </div>
      </section>

      {/* ---------------- Connect ---------------- */}
      <section className="hw-section" id="connect">
        <div className="hw-wrap">
          <Reveal className="hw-head">
            <h2>How an order travels through your system</h2>
            <p>
              The same connection runs for every table and branch. Pick a part
              to see what it does.
            </p>
          </Reveal>

          <div className="hw-arch">
            <SceneFrame position={[0, 1.2, 10.5]} fov={32} className="hw-canvas-wide" onHover={setArchHover}>
              <ArchScene active={node} />
            </SceneFrame>

            <div className="hw-arch-side" onMouseEnter={() => setArchHover(true)} onMouseLeave={() => setArchHover(false)}>
              <div className="hw-arch-tabs" role="tablist">
                {ARCH.map((a, i) => {
                  const Icon = a.icon;
                  return (
                    <button
                      key={a.title}
                      type="button"
                      role="tab"
                      aria-selected={i === node}
                      className={`hw-arch-tab ${i === node ? "on" : ""}`}
                      onClick={() => setNode(i)}
                    >
                      <Icon size={16} />
                      <span>{a.title}</span>
                      {i === node && (
                        <i
                          key={`n${node}`}
                          className="hw-tab-fill"
                          style={{
                            animationDuration: `${ARCH_MS}ms`,
                            animationPlayState: archHover ? "paused" : "running",
                          }}
                          onAnimationEnd={nextNode}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
              <AnimatePresence mode="wait">
                <motion.div
                  key={node}
                  className="hw-arch-detail"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.35, ease: EASE }}
                >
                  <span className="hw-arch-icon">
                    <ArchIcon size={18} />
                  </span>
                  <div>
                    <strong>{ARCH[node].title}</strong>
                    <p>{ARCH[node].text}</p>
                  </div>
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </div>
      </section>

      {/* ---------------- Kitchen display ---------------- */}
      <section className="hw-section hw-section-alt" id="kds">
        <div className="hw-wrap hw-kds">
          <div className="hw-kds-view">
            <SceneFrame position={[0, 0.4, 10]} fov={32}>
              <KdsScene />
            </SceneFrame>
            <div className="hw-legend">
              <span>
                <i style={{ background: C.ivory }} />
                New
              </span>
              <span>
                <i style={{ background: C.sage2 }} />
                Preparing
              </span>
              <span>
                <i style={{ background: C.mint }} />
                Ready
              </span>
            </div>
          </div>

          <div className="hw-kds-copy">
            <h2>Your kitchen display, ready on day one</h2>
            <p>
              Once your kitchens are set up, each one gets its own screen.
              Tickets move from new to ready as your team works through them.
            </p>
            <div className="hw-features">
              {KDS_FEATURES.map((f) => {
                const Icon = f.icon;
                return (
                  <div key={f.title} className="hw-feature">
                    <span>
                      <Icon size={18} />
                    </span>
                    <div>
                      <strong>{f.title}</strong>
                      <p>{f.text}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* ---------------- Checklist ---------------- */}
      <section className="hw-section">
        <div className="hw-wrap">
          <Reveal className="hw-head">
            <h2>What you bring, and what we set up</h2>
            <p>You share the details of your restaurant. SCANZA handles the connections.</p>
          </Reveal>
          <div className="hw-two">
            <div className="hw-box">
              <h3>You bring</h3>
              <ul className="hw-list hw-list-light">
                {BRING.map((b) => (
                  <li key={b}>
                    <Check size={16} />
                    {b}
                  </li>
                ))}
              </ul>
            </div>
            <div className="hw-box hw-box-deep">
              <h3>SCANZA sets up</h3>
              <ul className="hw-list">
                {SETUP.map((b) => (
                  <li key={b}>
                    <Check size={16} />
                    {b}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* ---------------- CTA ---------------- */}
      <section className="hw-section hw-section-tight" id="hw-cta">
        <div className="hw-wrap">
          <div className="hw-cta">
            <div className="hw-ring" aria-hidden="true" />
            <h2>Ready to set up your restaurant?</h2>
            <p>
              Tell us how many branches, tables and kitchens you run. We will
              show you what your setup would look like.
            </p>
            <div className="hw-actions hw-actions-center">
              <Link to={buildTableQrPath("the-punjab-house", "T-05")} className="hw-btn hw-btn-light">
                Try live QR menu
                <ArrowRight size={16} />
              </Link>
              <Link to="/res/the-punjab-house/res-dash" className="hw-btn hw-btn-outline">
                Open dashboard
              </Link>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}