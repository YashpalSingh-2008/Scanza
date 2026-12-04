import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { ChangeEvent, FocusEvent, FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AnimatePresence, MotionConfig, motion, useAnimationControls } from "framer-motion";
import { ArrowLeft, ArrowRight, Check, Eye, EyeOff, Info, Lock, Mail, X } from "lucide-react";
import "./Login.css";

/* ====================================================================
   Types
   ==================================================================== */

type Status = "idle" | "loading" | "success";
type Mood = "idle" | "focus" | "loading" | "success" | "error";
type NoticeKind = "error" | "info" | "success";

interface Notice {
  kind: NoticeKind;
  text: string;
}

interface Credentials {
  email: string;
  password: string;
  remember: boolean;
}

interface FieldErrors {
  email?: string;
  password?: string;
}

type AuthResult =
  | { ok: true; redirectTo?: string }
  | { ok: false; code: "not-configured" | "invalid-credentials" | "network" | "unknown"; message: string };

/* ====================================================================
   Authentication placeholders
   Replace the bodies of these two functions with your real
   authentication calls. The UI below already handles every result.
   ==================================================================== */

const REDIRECT_AFTER_LOGIN = "/dashboard";

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function signInWithPassword(_credentials: Credentials): Promise<AuthResult> {
  await wait(700);
  return {
    ok: false,
    code: "not-configured",
    message: "Sign-in is not connected to a backend yet. This page is a frontend placeholder, so nobody has been signed in.",
  };
}

async function startGoogleSignIn(): Promise<AuthResult> {
  return {
    ok: false,
    code: "not-configured",
    message: "Google sign-in is not connected yet. This button is a placeholder until authentication is set up.",
  };
}

/* ====================================================================
   Helpers
   ==================================================================== */

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const EASE = [0.22, 1, 0.36, 1] as const;

function validate(email: string, password: string): FieldErrors {
  const errors: FieldErrors = {};
  if (!email.trim()) errors.email = "Enter your email address.";
  else if (!EMAIL_PATTERN.test(email.trim())) errors.email = "Enter a valid email address, like name@restaurant.com.";
  if (!password) errors.password = "Enter your password.";
  else if (password.length < 8) errors.password = "Your password must be at least 8 characters.";
  return errors;
}

/* ====================================================================
   Small pieces
   ==================================================================== */

function Wordmark() {
  return (
    <Link to="/" className="login-wordmark" aria-label="SCANZA home">
      <svg className="login-mark" viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <rect x="3" y="3" width="10" height="10" rx="2.6" stroke="currentColor" strokeWidth="2" />
        <rect x="19" y="3" width="10" height="10" rx="2.6" stroke="currentColor" strokeWidth="2" />
        <rect x="3" y="19" width="10" height="10" rx="2.6" stroke="currentColor" strokeWidth="2" />
        <rect x="19.5" y="19.5" width="9" height="9" rx="2.2" fill="var(--login-lime)" />
        <path d="M6.5 8h3M22.5 8h3M6.5 24h3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" opacity=".55" />
      </svg>
      <span className="login-word">
        <b>SCANZA</b>
        <small>Restaurant platform</small>
      </span>
    </Link>
  );
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59A14.5 14.5 0 0 1 9.5 24c0-1.59.28-3.14.76-4.59l-7.98-6.19A23.99 23.99 0 0 0 0 24c0 3.87.92 7.53 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

/** A single hanging pendant lamp. Its light colour and strength follow the form's mood. */
function Lamp({ variant }: { variant: "a" | "b" | "c" }) {
  return (
    <div className={`login-lamp login-lamp--${variant}`}>
      <div className="login-swing">
        <span className="login-cord" />
        <span className="login-cone" />
        <span className="login-shade" />
        <span className="login-bulb" />
      </div>
      <span className="login-pool" />
    </div>
  );
}

function Scene() {
  return (
    <div className="login-scene" aria-hidden="true">
      <div className="login-ambient" />
      <div className="login-layer login-layer--far">
        <span className="login-ghost">SCANZA</span>
        {[0, 1, 2, 3, 4].map((i) => (
          <i key={i} className={`login-beam login-beam--${i}`} />
        ))}
      </div>
      <div className="login-layer login-layer--floor">
        <div className="login-floor">
          <i />
        </div>
      </div>
      <div className="login-layer login-layer--lamps">
        <Lamp variant="a" />
        <Lamp variant="b" />
        <Lamp variant="c" />
      </div>
      <div className="login-vignette" />
    </div>
  );
}

function Chips() {
  const items = [
    { a: "Table 08", b: "Order preparing" },
    { a: "Order #1042", b: "Ready to serve" },
    { a: "Table 14", b: "QR scanned" },
  ];
  return (
    <div className="login-chips" aria-hidden="true">
      {items.map((c, i) => (
        <div key={c.a} className={`login-chip login-chip--${i}`}>
          <i />
          <span>
            <b>{c.a}</b>
            <small>{c.b}</small>
          </span>
        </div>
      ))}
    </div>
  );
}

/* ====================================================================
   Page
   ==================================================================== */

export default function Login() {
  const navigate = useNavigate();
  const uid = useId();
  const ids = { email: `${uid}-email`, password: `${uid}-password`, emailErr: `${uid}-email-err`, passErr: `${uid}-pass-err` };

  const stageRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const timers = useRef<number[]>([]);
  const shake = useAnimationControls();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [touched, setTouched] = useState<{ email: boolean; password: boolean }>({ email: false, password: false });
  const [submitted, setSubmitted] = useState(false);
  const [status, setStatus] = useState<Status>("idle");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [focused, setFocused] = useState(false);
  const [flash, setFlash] = useState<"error" | "success" | null>(null);

  const errors = useMemo(() => validate(email, password), [email, password]);
  const visibleError = (k: keyof FieldErrors) => (touched[k] || submitted ? errors[k] : undefined);
  const busy = status !== "idle";

  const mood: Mood = flash ?? (status === "loading" ? "loading" : status === "success" ? "success" : focused ? "focus" : "idle");

  const later = (fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms));
  };

  const flashMood = (kind: "error" | "success") => {
    setFlash(kind);
    later(() => setFlash(null), 1600);
  };

  /* Page title + cleanup of pending timers */
  useEffect(() => {
    const previous = document.title;
    document.title = "Sign in · SCANZA";
    return () => {
      document.title = previous;
      timers.current.forEach((t) => window.clearTimeout(t));
    };
  }, []);

  /* Cursor-responsive depth. Throttled with requestAnimationFrame; skipped for touch and reduced motion. */
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !window.matchMedia("(pointer: fine)").matches) return;

    let raf = 0;
    let nx = 0;
    let ny = 0;
    let px = 0;
    let py = 0;

    const apply = () => {
      raf = 0;
      stage.style.setProperty("--mx", nx.toFixed(3));
      stage.style.setProperty("--my", ny.toFixed(3));
      const panel = panelRef.current;
      if (panel) {
        const r = panel.getBoundingClientRect();
        panel.style.setProperty("--px", `${px - r.left}px`);
        panel.style.setProperty("--py", `${py - r.top}px`);
      }
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(apply);
    };
    const onMove = (e: PointerEvent) => {
      nx = (e.clientX / window.innerWidth - 0.5) * 2;
      ny = (e.clientY / window.innerHeight - 0.5) * 2;
      px = e.clientX;
      py = e.clientY;
      schedule();
    };
    const onLeave = () => {
      nx = 0;
      ny = 0;
      schedule();
    };

    stage.addEventListener("pointermove", onMove, { passive: true });
    stage.addEventListener("pointerleave", onLeave);
    return () => {
      stage.removeEventListener("pointermove", onMove);
      stage.removeEventListener("pointerleave", onLeave);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  const clearSoftNotice = () => setNotice((n) => (n && n.kind !== "success" ? null : n));

  const onEmail = (e: ChangeEvent<HTMLInputElement>) => {
    setEmail(e.target.value);
    clearSoftNotice();
  };
  const onPassword = (e: ChangeEvent<HTMLInputElement>) => {
    setPassword(e.target.value);
    clearSoftNotice();
  };
  const markTouched = (k: "email" | "password") => () => setTouched((t) => ({ ...t, [k]: true }));

  const onFormFocus = () => setFocused(true);
  const onFormBlur = (e: FocusEvent<HTMLFormElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false);
  };

  const failWith = (text: string, kind: NoticeKind = "error") => {
    setNotice({ kind, text });
    if (kind === "error") {
      flashMood("error");
      void shake.start({ x: [0, -8, 8, -5, 5, 0], transition: { duration: 0.45 } });
    }
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;

    setSubmitted(true);
    if (errors.email || errors.password) {
      failWith("Please check the highlighted fields and try again.");
      (errors.email ? emailRef.current : passwordRef.current)?.focus();
      return;
    }

    setNotice(null);
    setStatus("loading");
    try {
      const result = await signInWithPassword({ email: email.trim(), password, remember });
      if (result.ok) {
        setStatus("success");
        setNotice({ kind: "success", text: "Signed in. Taking you to your restaurant." });
        flashMood("success");
        later(() => navigate(result.redirectTo ?? REDIRECT_AFTER_LOGIN, { replace: true }), 900);
      } else {
        setStatus("idle");
        failWith(result.message, result.code === "not-configured" ? "info" : "error");
      }
    } catch {
      setStatus("idle");
      failWith("We could not reach SCANZA. Check your connection and try again.");
    }
  };

  const handleGoogle = async () => {
    if (busy) return;
    const result = await startGoogleSignIn();
    if (result.ok) navigate(result.redirectTo ?? REDIRECT_AFTER_LOGIN, { replace: true });
    else failWith(result.message, result.code === "not-configured" ? "info" : "error");
  };

  const emailError = visibleError("email");
  const passError = visibleError("password");

  return (
    <MotionConfig reducedMotion="user">
      <div className="login-stage" ref={stageRef} data-mood={mood}>
        <div className="login-inner">
          <Scene />

          <header className="login-top">
            <Wordmark />
            <Link to="/" className="login-back">
              <ArrowLeft size={16} aria-hidden="true" />
              Back to home
            </Link>
          </header>

          <main className="login-main">
            <motion.section
              className="login-story"
              initial="hidden"
              animate="show"
              variants={{ hidden: {}, show: { transition: { staggerChildren: 0.12, delayChildren: 0.15 } } }}
              aria-label="About SCANZA"
            >
              <motion.span className="login-eyebrow" variants={{ hidden: { opacity: 0, y: 14 }, show: { opacity: 1, y: 0, transition: { duration: 0.6, ease: EASE } } }}>
                <i aria-hidden="true" />
                Restaurant operations platform
              </motion.span>
              {["Every table.", "Every order.", "One calm kitchen."].map((line, i) => (
                <motion.span
                  key={line}
                  className={`login-line ${i === 2 ? "is-accent" : ""}`}
                  variants={{ hidden: { opacity: 0, y: 26 }, show: { opacity: 1, y: 0, transition: { duration: 0.8, ease: EASE } } }}
                >
                  {line}
                </motion.span>
              ))}
              <Chips />
            </motion.section>

            <motion.div
              className="login-panel"
              ref={panelRef}
              initial={{ opacity: 0, y: 32, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.9, ease: EASE, delay: 0.25 }}
            >
              <motion.form className="login-form" noValidate onSubmit={handleSubmit} onFocusCapture={onFormFocus} onBlurCapture={onFormBlur} animate={shake} aria-labelledby={`${uid}-title`}>
                <h1 id={`${uid}-title`} className="login-title">
                  Welcome back.
                </h1>
                <p className="login-sub">Your restaurant operations, all in one place.</p>

                <AnimatePresence initial={false}>
                  {notice && (
                    <motion.div
                      key={notice.text}
                      className={`login-notice is-${notice.kind}`}
                      role={notice.kind === "error" ? "alert" : "status"}
                      initial={{ opacity: 0, height: 0, marginBottom: 0 }}
                      animate={{ opacity: 1, height: "auto", marginBottom: 18 }}
                      exit={{ opacity: 0, height: 0, marginBottom: 0 }}
                      transition={{ duration: 0.3, ease: EASE }}
                    >
                      <div className="login-notice-row">
                        <span className="login-notice-icon">{notice.kind === "success" ? <Check size={15} aria-hidden="true" /> : <Info size={15} aria-hidden="true" />}</span>
                        <p>{notice.text}</p>
                        {notice.kind !== "success" && (
                          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss message">
                            <X size={15} />
                          </button>
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                <div className={`login-field ${emailError ? "has-error" : ""}`}>
                  <label htmlFor={ids.email}>Email address</label>
                  <div className="login-control">
                    <Mail size={18} aria-hidden="true" />
                    <input
                      id={ids.email}
                      ref={emailRef}
                      type="email"
                      inputMode="email"
                      autoComplete="username"
                      autoCapitalize="none"
                      spellCheck={false}
                      placeholder="you@restaurant.com"
                      value={email}
                      onChange={onEmail}
                      onBlur={markTouched("email")}
                      disabled={busy}
                      aria-invalid={emailError ? true : undefined}
                      aria-describedby={emailError ? ids.emailErr : undefined}
                    />
                  </div>
                  <AnimatePresence initial={false}>
                    {emailError && (
                      <motion.p key="e" id={ids.emailErr} className="login-error" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
                        {emailError}
                      </motion.p>
                    )}
                  </AnimatePresence>
                </div>

                <div className={`login-field ${passError ? "has-error" : ""}`}>
                  <label htmlFor={ids.password}>Password</label>
                  <div className="login-control">
                    <Lock size={18} aria-hidden="true" />
                    <input
                      id={ids.password}
                      ref={passwordRef}
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      placeholder="Enter your password"
                      value={password}
                      onChange={onPassword}
                      onBlur={markTouched("password")}
                      disabled={busy}
                      aria-invalid={passError ? true : undefined}
                      aria-describedby={passError ? ids.passErr : undefined}
                    />
                    <button type="button" className="login-eye" onClick={() => setShowPassword((s) => !s)} aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword}>
                      <AnimatePresence mode="wait" initial={false}>
                        <motion.span key={showPassword ? "off" : "on"} initial={{ opacity: 0, rotate: -20, scale: 0.8 }} animate={{ opacity: 1, rotate: 0, scale: 1 }} exit={{ opacity: 0, rotate: 20, scale: 0.8 }} transition={{ duration: 0.16 }}>
                          {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                        </motion.span>
                      </AnimatePresence>
                    </button>
                  </div>
                  <AnimatePresence initial={false}>
                    {passError && (
                      <motion.p key="p" id={ids.passErr} className="login-error" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
                        {passError}
                      </motion.p>
                    )}
                  </AnimatePresence>
                </div>

                <div className="login-row">
                  <label className="login-check">
                    <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} disabled={busy} />
                    <span className="login-check-box" aria-hidden="true">
                      <Check size={12} strokeWidth={3.4} />
                    </span>
                    Remember me
                  </label>
                  <Link to="/forgot-password" className="login-link">
                    Forgot password?
                  </Link>
                </div>

                <button type="submit" className={`login-submit is-${status}`} disabled={busy} aria-busy={status === "loading"}>
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.span key={status} className="login-submit-inner" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.18 }}>
                      {status === "loading" ? (
                        <>
                          <i className="login-spin" aria-hidden="true" />
                          Signing in...
                        </>
                      ) : status === "success" ? (
                        <>
                          <Check size={18} strokeWidth={3} aria-hidden="true" />
                          Signed in
                        </>
                      ) : (
                        <>
                          Sign in to SCANZA
                          <ArrowRight size={18} aria-hidden="true" />
                        </>
                      )}
                    </motion.span>
                  </AnimatePresence>
                </button>

                <div className="login-divider">
                  <span>or</span>
                </div>

                <button type="button" className="login-google" onClick={handleGoogle} disabled={busy}>
                  <GoogleIcon />
                  Continue with Google
                  <em>Soon</em>
                </button>

                <p className="login-signup">
                  New to SCANZA?{" "}
                  <Link to="/signup" className="login-link">
                    Create an account.
                  </Link>
                </p>
              </motion.form>
            </motion.div>
          </main>

          <footer className="login-foot">
            <span>© {new Date().getFullYear()} SCANZA</span>
            <nav aria-label="Legal and support">
              <Link to="/privacy">Privacy Policy</Link>
              <Link to="/terms">Terms of Service</Link>
              <Link to="/support">Support</Link>
            </nav>
          </footer>
        </div>
      </div>
    </MotionConfig>
  );
}