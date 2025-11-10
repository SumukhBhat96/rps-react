import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Volume2, VolumeX, RotateCcw, Sparkles } from 'lucide-react';
import { CHOICES, decide, pickCPU } from './lib/game';

// ---- Theme (dark mode) helper ----
function useTheme() {
  const [theme, setTheme] = useState(() => localStorage.getItem('theme') || 'dark');
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark'); else root.classList.remove('dark');
    localStorage.setItem('theme', theme);
  }, [theme]);
  return { theme, setTheme };
}

// ---- Haptics helper (mobile vibration) ----
function vibrate(pattern) {
  try { if (navigator.vibrate) navigator.vibrate(pattern); } catch (_) {}
}

// -----------------------------
// Tiny sound engine (no assets)
// -----------------------------
function useSound(enabled = true) {
  const ctxRef = useRef(null);
  const ensureCtx = () => {
    if (!ctxRef.current) ctxRef.current = new (window.AudioContext || window.webkitAudioContext)();
    if (ctxRef.current.state === 'suspended') ctxRef.current.resume();
    return ctxRef.current;
  };

  const beep = (freq = 440, duration = 0.08, type = 'sine', gain = 0.04) => {
    if (!enabled) return;
    const ctx = ensureCtx();
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type; osc.frequency.value = freq; g.gain.value = gain;
    osc.connect(g); g.connect(ctx.destination);
    const now = ctx.currentTime; osc.start(now); osc.stop(now + duration);
  };

  const chord = (freqs = [440, 660], duration = 0.18, type = 'sine', gain = 0.03) => {
    if (!enabled) return;
    const ctx = ensureCtx(); const now = ctx.currentTime;
    freqs.forEach((f) => {
      const o = ctx.createOscillator(); const g = ctx.createGain();
      o.type = type; o.frequency.value = f; g.gain.value = gain;
      o.connect(g); g.connect(ctx.destination);
      o.start(now); o.stop(now + duration);
    });
  };

  const click = () => beep(520, 0.05, 'square', 0.05);
  const winJingle = () => chord([554, 659, 880], 0.22, 'triangle', 0.035);
  const loseJingle = () => chord([196, 185], 0.25, 'sawtooth', 0.03);
  const drawTick = () => beep(420, 0.05, 'sine', 0.04);

  return { click, winJingle, loseJingle, drawTick };
}

// Tiny confetti-like particle burst
function ParticleBurst({ triggerKey, color = '#22d3ee' }) {
  const particles = useMemo(() => Array.from({ length: 22 }, (_, i) => i), [triggerKey]);
  return (
    <div className="pointer-events-none absolute inset-0 overflow-visible">
      {particles.map((i) => {
        const angle = (i / particles.length) * Math.PI * 2;
        const dx = Math.cos(angle);
        const dy = Math.sin(angle);
        return (
          <motion.span
            key={`${triggerKey}-${i}`}
            initial={{ x: 0, y: 0, opacity: 1, scale: 0.8 }}
            animate={{ x: dx * 140, y: dy * 140, opacity: 0, scale: 1.1 }}
            transition={{ duration: 0.8, ease: 'easeOut' }}
            className="absolute left-1/2 top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full"
            style={{ background: color, boxShadow: `0 0 8px ${color}` }}
          />
        );
      })}
    </div>
  );
}

// Full-screen confetti overlay for match win
function ConfettiScreen({ show }) {
  const layers = Array.from({ length: 6 }, (_, i) => i);
  return (
    <AnimatePresence>
      {show && (
        <motion.div className="fixed inset-0 z-50 pointer-events-none" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          {layers.map((l) => (
            <ParticleBurst key={`conf-${l}`} triggerKey={l} color={l % 2 ? '#22d3ee' : '#a78bfa'} />
          ))}
          <motion.div initial={{ opacity: 1 }} animate={{ opacity: 1 }} transition={{ delay: 1.2, duration: 0.01 }} />
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export default function App() {
  const [muted, setMuted] = useState(false);
  const { click, winJingle, loseJingle, drawTick } = useSound(!muted);
  const { theme, setTheme } = useTheme();

  // Fixed 10 rounds with sudden-death on tie
  const BEST_OF = 10;

  const [playerPick, setPlayerPick] = useState(null);
  const [cpuPick, setCpuPick] = useState(null);
  const [status, setStatus] = useState('ready'); // 'ready' | 'thinking' | 'reveal'
  const [result, setResult] = useState(null);    // 'win' | 'lose' | 'draw' | null
  const [rounds, setRounds] = useState(() => {
    const saved = localStorage.getItem('rps-rounds');
    return saved ? JSON.parse(saved) : { player: 0, cpu: 0 };
  });
  const [totals, setTotals] = useState(() => {
    const saved = localStorage.getItem('rps-totals');
    return saved ? JSON.parse(saved) : { wins: 0, losses: 0, draws: 0 };
  });
  // round counter & sudden-death flag
  const [roundNumber, setRoundNumber] = useState(() => {
    const saved = localStorage.getItem('rps-roundNumber');
    const n = parseInt(saved || '1', 10);
    return Number.isFinite(n) && n >= 1 ? n : 1;
  });
  const [suddenDeath, setSuddenDeath] = useState(() => localStorage.getItem('rps-sudden') === '1');

  const [shakeKey, setShakeKey] = useState(0);
  const [burstKey, setBurstKey] = useState(0);
  const [showMatchModal, setShowMatchModal] = useState(false);
  const [confetti, setConfetti] = useState(false);
  const [matchWinner, setMatchWinner] = useState(null); // 'player'|'cpu'|null

  useEffect(() => { localStorage.setItem('rps-rounds', JSON.stringify(rounds)); }, [rounds]);
  useEffect(() => { localStorage.setItem('rps-totals', JSON.stringify(totals)); }, [totals]);
  useEffect(() => { localStorage.setItem('rps-roundNumber', String(roundNumber)); }, [roundNumber]);
  useEffect(() => { localStorage.setItem('rps-sudden', suddenDeath ? '1' : '0'); }, [suddenDeath]);

  const handlePick = (id) => {
    if (status === 'thinking') return;
    click();
    setPlayerPick(id);
    setStatus('thinking');
    setResult(null);
    setCpuPick(null);

    const delay = 550 + Math.random() * 250;
    setTimeout(() => {
      const c = pickCPU();
      setCpuPick(c);
      const r = decide(id, c);
      setResult(r);
      setStatus('reveal');
      setShakeKey((k) => k + 1);

      if (r === 'win') {
        setRounds((s) => ({ ...s, player: s.player + 1 }));
        setTotals((t) => ({ ...t, wins: t.wins + 1 }));
        winJingle(); vibrate([0, 40, 40, 80]); setBurstKey((b) => b + 1);
      } else if (r === 'lose') {
        setRounds((s) => ({ ...s, cpu: s.cpu + 1 }));
        setTotals((t) => ({ ...t, losses: t.losses + 1 }));
        loseJingle(); vibrate([0, 20]);
      } else {
        setTotals((t) => ({ ...t, draws: t.draws + 1 }));
        drawTick(); vibrate([0, 10]);
      }

      // advance round counter after each completed round
      setRoundNumber((n) => n + 1);
    }, delay);
  };

  // End-of-match control: exactly 10 rounds, then sudden death if tied
  useEffect(() => {
    const finishedInitial = roundNumber > BEST_OF; // we increment after every round

    if (!suddenDeath) {
      if (finishedInitial) {
        if (rounds.player !== rounds.cpu) {
          const winner = rounds.player > rounds.cpu ? 'player' : 'cpu';
          setMatchWinner(winner); setShowMatchModal(true); setConfetti(winner === 'player');
        } else {
          setSuddenDeath(true); // tie → enable sudden death
        }
      }
    } else {
      // sudden death: any non-draw result ends the match
      if (status === 'reveal' && (result === 'win' || result === 'lose')) {
        const winner = result === 'win' ? 'player' : 'cpu';
        setMatchWinner(winner); setShowMatchModal(true); setConfetti(winner === 'player');
      }
    }
  }, [roundNumber, rounds, suddenDeath, status, result]);

  const resetRoundUI = () => {
    setPlayerPick(null); setCpuPick(null); setStatus('ready'); setResult(null);
  };

  const resetMatch = () => {
    click();
    resetRoundUI();
    setRounds({ player: 0, cpu: 0 });
    setRoundNumber(1);
    setSuddenDeath(false);
    setShowMatchModal(false); setConfetti(false); setMatchWinner(null);
  };

  const hardResetAll = () => {
    click();
    resetMatch();
    setTotals({ wins: 0, losses: 0, draws: 0 });
    localStorage.removeItem('rps-rounds');
    localStorage.removeItem('rps-roundNumber');
    localStorage.removeItem('rps-sudden');
    localStorage.removeItem('rps-totals');
  };

  const banner = useMemo(() => {
    if (suddenDeath) {
      if (status !== 'reveal') return { text: 'Sudden death — first win takes it!', color: 'text-amber-600 dark:text-amber-300' };
      if (result === 'win')  return { text: 'You WIN the match! 🏆',     color: 'text-emerald-600 dark:text-emerald-300' };
      if (result === 'lose') return { text: 'Computer wins the match.',   color: 'text-rose-600 dark:text-rose-300' };
      return { text: 'Draw — sudden death continues…',                     color: 'text-cyan-600 dark:text-cyan-300' };
    }
    if (status !== 'reveal') return { text: `Round ${Math.min(roundNumber, BEST_OF)} of ${BEST_OF}`, color: 'text-slate-600 dark:text-slate-300' };
    if (result === 'win')  return { text: 'You win this round!', color: 'text-emerald-600 dark:text-emerald-300' };
    if (result === 'lose') return { text: 'You lose this round.', color: 'text-rose-600 dark:text-rose-300' };
    return { text: 'This round is a draw', color: 'text-cyan-600 dark:text-cyan-300' };
  }, [result, status, roundNumber, suddenDeath]);

  // UI atoms
  const ChoiceButton = ({ c, onClick, active }) => (
    <button
      onClick={onClick}
      className={`group relative flex flex-1 min-w-[110px] items-center justify-center gap-2 rounded-2xl border border-slate-200/50 bg-white/70 px-4 py-3 text-slate-800 shadow-sm backdrop-blur transition-all hover:scale-[1.02] hover:bg-white dark:border-white/10 dark:bg-white/5 dark:text-white ${active ? 'ring-2 ring-cyan-500/60' : ''}`}
    >
      <span className="text-xl" aria-hidden>{c.emoji}</span>
      <span className="text-sm font-medium">{c.label}</span>
      <span className="absolute inset-0 -z-10 rounded-2xl opacity-0 blur-xl transition group-hover:opacity-30" />
    </button>
  );

  const PickCard = ({ who, pick, highlight }) => {
    const selected = CHOICES.find((c) => c.id === pick);
    const glow = highlight === 'win' ? 'shadow-[0_0_24px_rgba(16,185,129,.45)]' : highlight === 'lose' ? 'shadow-[0_0_24px_rgba(244,63,94,.45)]' : highlight === 'draw' ? 'shadow-[0_0_24px_rgba(34,211,238,.45)]' : '';

    return (
      <motion.div
        key={`${who}-${pick}-${result}-${shakeKey}`}
        initial={{ y: -6, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 300, damping: 18 }}
        className={`relative flex h-40 md:h-48 w-full items-center justify-center rounded-3xl border bg-white/70 p-4 text-5xl text-slate-900 shadow-sm ${glow} dark:border-white/10 dark:bg-white/5 dark:text-white`}
      >
        {status === 'thinking' && who === 'cpu' ? (
          <motion.div className="h-7 w-24 rounded-full bg-slate-300/40 dark:bg-white/10" animate={{ opacity: [0.4, 1, 0.4] }} transition={{ repeat: Infinity, duration: 1.1 }} />
        ) : selected ? (
          <motion.span key={`${who}-${selected.id}`} initial={{ scale: 0.8, rotate: -10 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 16 }}>
            {selected.emoji}
          </motion.span>
        ) : (
          <span className="text-4xl text-slate-400 dark:text-white/20">—</span>
        )}

        {highlight === 'win' && who === 'player' && <ParticleBurst triggerKey={burstKey} color="#34d399" />}
      </motion.div>
    );
  };

  const outcomeFor = (who) => {
    if (status !== 'reveal') return null;
    if (result === 'draw') return 'draw';
    return (who === 'player' && result === 'win') || (who === 'cpu' && result === 'lose') ? 'win' : 'lose';
  };

  const Logo = () => (
    <div className="mx-auto mb-2 inline-flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-500 to-indigo-500 text-white shadow">
      <span className="text-sm font-bold">RPS</span>
    </div>
  );

  return (
    <div className="app-surface min-h-screen w-full text-slate-900 dark:text-white">
      {/* Confetti overlay */}
      <ConfettiScreen show={confetti} />

      <div className="mx-auto max-w-5xl px-4 py-6 md:py-10">
        {/* Centered HUD */}
        <div className="mb-6 flex flex-col items-center text-center md:mb-10">
          <Logo />
          <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">Rock • Paper • Scissors</h1>
          <div className="mt-2 text-sm text-slate-600 dark:text-white/60">
            {!suddenDeath ? (
              <>Round {Math.min(roundNumber, BEST_OF)} of {BEST_OF}</>
            ) : (
              <>Sudden death</>
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <button onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} className="rounded-xl border border-slate-200/60 bg-white/70 px-3 py-2 text-sm text-slate-800 shadow-sm hover:bg-white dark:border-white/10 dark:bg-white/5 dark:text-white">
              {theme === 'dark' ? 'Light mode' : 'Dark mode'}
            </button>
            <button onClick={() => setMuted((m) => !m)} className="group flex items-center gap-2 rounded-xl border border-slate-200/60 bg-white/70 px-3 py-2 text-sm text-slate-800 shadow-sm hover:bg-white dark:border-white/10 dark:bg-white/5 dark:text-white">
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              <span>{muted ? 'Muted' : 'Sound on'}</span>
            </button>
            <button onClick={resetMatch} className="group flex items-center gap-2 rounded-xl border border-slate-200/60 bg-white/70 px-3 py-2 text-sm text-slate-800 shadow-sm hover:bg-white dark:border-white/10 dark:bg-white/5 dark:text-white">
              <RotateCcw className="h-4 w-4" />
              <span>New Match</span>
            </button>
            <button onClick={hardResetAll} className="group flex items-center gap-2 rounded-xl border border-rose-300/60 bg-rose-50/80 px-3 py-2 text-sm text-rose-800 shadow-sm hover:bg-rose-50 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
              <span>Reset All</span>
            </button>
          </div>

          {/* Status banner */}
          <div className="relative mt-5 w-full">
            <div className="mx-auto max-w-md rounded-3xl border border-slate-200/60 bg-white/70 p-4 text-center text-base font-medium text-slate-800 shadow-sm dark:border-white/10 dark:bg-white/5 dark:text-white">
              <AnimatePresence mode="wait">
                <motion.div
                  key={`${status}-${result}-${rounds.player}-${rounds.cpu}-${roundNumber}-${suddenDeath}`}
                  initial={{ y: 10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -10, opacity: 0 }}
                  transition={{ duration: 0.2 }} className={`${banner.color}`}
                >
                  {banner.text}
                </motion.div>
              </AnimatePresence>
              <Sparkles className="pointer-events-none absolute -right-4 -top-4 h-16 w-16 text-slate-400/20 dark:text-white/10" />
            </div>
          </div>
        </div>

        {/* Scoreboard */}
        <div className="mb-8 grid grid-cols-3 gap-4">
          <div className="rounded-3xl border border-slate-200/60 bg-white/70 p-5 text-slate-800 shadow-sm dark:border-white/10 dark:bg-white/5 dark:text-white">
            <div className="text-sm text-slate-600 dark:text-white/60">You</div>
            <div className="mt-1 text-3xl font-semibold">{rounds.player}</div>
          </div>
          <div className="rounded-3xl border border-slate-200/60 bg-white/70 p-5 text-center text-slate-800 shadow-sm dark:border-white/10 dark:bg-white/5 dark:text-white">
            <div className="text-xs uppercase tracking-widest text-slate-600 dark:text-white/60">Match</div>
            <div className="mt-1 text-sm">
              {!suddenDeath ? (
                <>Round {Math.min(roundNumber, BEST_OF)} of {BEST_OF}</>
              ) : (
                <>Sudden death</>
              )}
            </div>
          </div>
          <div className="rounded-3xl border border-slate-200/60 bg-white/70 p-5 text-right text-slate-800 shadow-sm dark:border-white/10 dark:bg-white/5 dark:text-white">
            <div className="text-sm text-slate-600 dark:text-white/60">Computer</div>
            <div className="mt-1 text-3xl font-semibold">{rounds.cpu}</div>
          </div>
        </div>

        {/* Arena */}
        <div className="mb-8 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <div className="text-sm text-slate-600 dark:text-white/60">Your pick</div>
            <PickCard who="player" pick={playerPick} highlight={outcomeFor('player')} />
          </div>
          <div className="space-y-2">
            <div className="text-sm text-slate-600 dark:text-white/60">Computer pick</div>
            <PickCard who="cpu" pick={cpuPick} highlight={outcomeFor('cpu')} />
          </div>
        </div>

        {/* Controls */}
        <div className="relative">
          <div className="mb-3 text-sm text-slate-600 dark:text-white/60">Choose your move</div>
          <div className="flex flex-wrap justify-center gap-3">
            {CHOICES.map((c) => (
              <ChoiceButton key={c.id} c={c} onClick={() => handlePick(c.id)} active={playerPick === c.id && status !== 'reveal'} />
            ))}
          </div>
          <div className="pointer-events-none absolute -inset-x-4 bottom-[-24px] mx-auto h-16 w-[90%] rounded-full bg-gradient-to-r from-cyan-500/10 via-fuchsia-500/10 to-indigo-500/10 blur-2xl" />
        </div>

        {/* Totals footer */}
        <div className="mt-10 grid grid-cols-3 gap-3 text-xs text-slate-600 dark:text-white/60 md:max-w-lg md:mx-auto">
          <div className="rounded-xl border border-slate-200/60 bg-white/70 p-3 text-center dark:border-white/10 dark:bg-white/5">Wins: <span className="font-semibold">{totals.wins}</span></div>
          <div className="rounded-xl border border-slate-200/60 bg-white/70 p-3 text-center dark:border-white/10 dark:bg-white/5">Losses: <span className="font-semibold">{totals.losses}</span></div>
          <div className="rounded-xl border border-slate-200/60 bg-white/70 p-3 text-center dark:border-white/10 dark:bg-white/5">Draws: <span className="font-semibold">{totals.draws}</span></div>
        </div>
      </div>

      {/* Match result modal */}
      <AnimatePresence>
        {showMatchModal && (
          <motion.div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <motion.div className="w-full max-w-md rounded-2xl border border-white/10 bg-white/90 p-6 text-center text-slate-900 shadow-xl backdrop-blur dark:bg-[#101828] dark:text-white" initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 20, opacity: 0 }}>
              <h2 className="text-xl font-semibold">{matchWinner === 'player' ? 'You won the match! 🎉' : 'Computer won the match.'}</h2>
              <p className="mt-2 text-sm text-slate-600 dark:text-white/70">
                Final score after {roundNumber - 1} rounds: You {rounds.player} — {rounds.cpu} CPU
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                <button onClick={resetMatch} className="rounded-xl border border-slate-200/60 bg-white px-4 py-2 text-sm text-slate-800 shadow-sm hover:bg-slate-50 dark:border-white/10 dark:bg-white/5 dark:text-white">Play Again</button>
                <button onClick={hardResetAll} className="rounded-xl border border-rose-300/60 bg-rose-50 px-4 py-2 text-sm text-rose-800 shadow-sm hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">Reset All</button>
                <button onClick={() => setShowMatchModal(false)} className="rounded-xl border border-slate-200/60 bg-white px-4 py-2 text-sm text-slate-800 shadow-sm hover:bg-slate-50 dark:border-white/10 dark:bg-white/5 dark:text-white">Close</button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
