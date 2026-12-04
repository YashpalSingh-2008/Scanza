import { motion } from "framer-motion";

export type Mood = "calm" | "happy" | "surprised";

type Props = {
  armL?: number;      // degrees the LEFT arm is raised (0 = hanging down)
  armR?: number;      // degrees the RIGHT arm is raised
  mood?: Mood;
  walking?: boolean;
  scanner?: boolean;  // holds a handheld scanner in the right hand
  className?: string;
};

const DP = "#354B3A", SG = "#526B56", IV = "#F8F8F3";
const ARM = { type: "spring" as const, stiffness: 130, damping: 11 };

/* Scanny, the SCANZA helper. Arms, legs and eyes animate independently so each
   scene can pose him differently. Arms pivot at the shoulder (originY ~ 0.12). */
export default function Scanny({ armL = 0, armR = 0, mood = "calm", walking = false, scanner = false, className = "" }: Props) {
  const eye = mood === "happy" ? 0.28 : mood === "surprised" ? 1.3 : 1;
  const stepA = walking ? { rotate: [16, -16, 16] } : { rotate: 0 };
  const stepB = walking ? { rotate: [-16, 16, -16] } : { rotate: 0 };
  const stepT = walking ? { duration: 0.7, repeat: Infinity, ease: "easeInOut" as const } : { duration: 0.3 };

  return (
    <svg className={"au-scanny " + className} viewBox="0 -12 120 202" role="img" aria-label="Scanny, the SCANZA helper">
      <ellipse cx="60" cy="184" rx="34" ry="5" fill="rgba(53,75,58,.18)" />

      {/* legs */}
      <motion.g style={{ originX: 0.5, originY: 0 }} initial={false} animate={stepA} transition={stepT}>
        <rect x="40" y="132" width="14" height="40" rx="7" fill={DP} />
        <ellipse cx="47" cy="174" rx="12" ry="7" fill={SG} />
      </motion.g>
      <motion.g style={{ originX: 0.5, originY: 0 }} initial={false} animate={stepB} transition={stepT}>
        <rect x="66" y="132" width="14" height="40" rx="7" fill={DP} />
        <ellipse cx="73" cy="174" rx="12" ry="7" fill={SG} />
      </motion.g>

      {/* left arm */}
      <motion.g style={{ originX: 0.5, originY: 0.12 }} initial={false} animate={{ rotate: armL }} transition={ARM}>
        <rect x="14" y="78" width="14" height="44" rx="7" fill={DP} />
        <circle cx="21" cy="124" r="8" fill={IV} stroke={SG} strokeWidth="2" />
      </motion.g>

      {/* body, apron, bow tie */}
      <rect x="28" y="70" width="64" height="68" rx="22" fill={DP} />
      <path d="M44 86h32v44a8 8 0 0 1-8 8H52a8 8 0 0 1-8-8z" fill={IV} />
      <path d="M52 76l8 5 8-5v10l-8-5-8 5z" fill={SG} />

      {/* right arm (+ scanner) */}
      <motion.g style={{ originX: 0.5, originY: 0.12 }} initial={false} animate={{ rotate: -armR }} transition={ARM}>
        <rect x="92" y="78" width="14" height="44" rx="7" fill={DP} />
        <circle cx="99" cy="124" r="8" fill={IV} stroke={SG} strokeWidth="2" />
        {scanner && (
          <g>
            <rect x="90" y="116" width="18" height="26" rx="5" fill={SG} />
            <rect x="94" y="120" width="10" height="6" rx="2" fill={IV} />
            <circle cx="99" cy="141" r="3.5" fill="#C9D6C6" />
          </g>
        )}
      </motion.g>

      {/* head */}
      <line x1="60" y1="8" x2="60" y2="-2" stroke={SG} strokeWidth="3" strokeLinecap="round" />
      <circle className="au-ant" cx="60" cy="-5" r="5" fill={SG} />
      <rect x="20" y="8" width="80" height="60" rx="26" fill={IV} stroke={SG} strokeWidth="2" />
      <rect x="30" y="22" width="60" height="32" rx="16" fill={DP} />
      <g className="au-blink">
        <motion.ellipse cx="47" cy="37" rx="5" ry="6.5" fill={IV} style={{ originX: 0.5, originY: 0.5 }} initial={false} animate={{ scaleY: eye }} />
        <motion.ellipse cx="73" cy="37" rx="5" ry="6.5" fill={IV} style={{ originX: 0.5, originY: 0.5 }} initial={false} animate={{ scaleY: eye }} />
      </g>
      <path d="M52 47q8 6 16 0" stroke={IV} strokeWidth="2.5" strokeLinecap="round" fill="none" style={{ opacity: mood === "happy" ? 1 : 0, transition: "opacity .2s" }} />
      <circle cx="60" cy="48" r="2.6" fill={IV} style={{ opacity: mood === "surprised" ? 1 : 0, transition: "opacity .2s" }} />
    </svg>
  );
}