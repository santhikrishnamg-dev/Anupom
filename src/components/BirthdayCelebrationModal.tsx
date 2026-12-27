import React, { useEffect, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import { 
  Sparkles, 
  X, 
  Heart, 
  PartyPopper, 
  Send, 
  Volume2, 
  VolumeX, 
  Check, 
  Share2, 
  Cake, 
  Award,
  Building2,
  Calendar
} from 'lucide-react';
import { Employee } from '../types';
import { useHR } from '../context/HRContext';
import { DEFAULT_COMPANY_NAME_EN, getCompanyShortName } from '../utils/companyBrandSync';
import { playBirthdayCelebrationChime } from '../utils/birthdayUtils';

interface BirthdayCelebrationModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** The employee who is celebrating. If undefined, uses celebrants list */
  celebrantEmployee?: Employee;
  /** List of all employees celebrating today */
  allCelebrants?: Employee[];
  /** Whether the current logged-in user is the one celebrating */
  isSelfCelebration?: boolean;
}

// Vibrant festive color palette for fireworks and balloons
const FESTIVE_COLORS = [
  '#f59e0b', // Amber Gold
  '#ef4444', // Crimson Red
  '#06b6d4', // Cyan Sky
  '#ec4899', // Hot Pink
  '#8b5cf6', // Royal Purple
  '#10b981', // Emerald Green
  '#f97316', // Tangelo Orange
  '#3b82f6'  // Electric Blue
];

export const BirthdayCelebrationModal: React.FC<BirthdayCelebrationModalProps> = ({
  isOpen,
  onClose,
  celebrantEmployee,
  allCelebrants = [],
  isSelfCelebration = false
}) => {
  const { company } = useHR();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [reactionSent, setReactionSent] = useState<string | null>(null);
  const [customWish, setCustomWish] = useState('');
  const [wishDelivered, setWishDelivered] = useState(false);
  const [activeReactionCount, setActiveReactionCount] = useState<Record<string, number>>({
    '🎂': 14,
    '🎈': 22,
    '🎉': 38,
    '👏': 19,
    '💖': 27
  });

  const primaryCelebrant = celebrantEmployee || allCelebrants[0];

  // Confetti instance configured with useWorker: false to prevent OffscreenCanvas cross-thread errors
  const confettiInstanceRef = useRef<ReturnType<typeof confetti.create> | null>(null);
  useEffect(() => {
    try {
      confettiInstanceRef.current = confetti.create(undefined, {
        resize: true,
        useWorker: false
      });
    } catch (_) {
      confettiInstanceRef.current = null;
    }
    return () => {
      try {
        if (confettiInstanceRef.current) {
          confettiInstanceRef.current.reset();
        }
      } catch (_) {}
    };
  }, []);

  // Trigger rich confetti cannon bursts
  const triggerConfettiCannons = () => {
    try {
      const fire = confettiInstanceRef.current || confetti;
      // Left cannon
      fire({
        particleCount: 50,
        angle: 60,
        spread: 70,
        origin: { x: 0.1, y: 0.75 },
        colors: FESTIVE_COLORS,
        disableForReducedMotion: false
      });
      // Right cannon
      fire({
        particleCount: 50,
        angle: 120,
        spread: 70,
        origin: { x: 0.9, y: 0.75 },
        colors: FESTIVE_COLORS,
        disableForReducedMotion: false
      });
      // Center star burst
      fire({
        particleCount: 40,
        spread: 100,
        origin: { x: 0.5, y: 0.4 },
        shapes: ['star', 'circle'],
        colors: ['#fbbf24', '#f43f5e', '#38bdf8', '#a855f7']
      });
    } catch (_) {}
  };

  // Canvas-based interactive fireworks particle engine
  useEffect(() => {
    if (!isOpen) return;

    // Play celebration audio fanfare if enabled
    if (soundEnabled) {
      playBirthdayCelebrationChime();
    }

    // Launch initial confetti volley
    triggerConfettiCannons();
    const confettiInterval = setInterval(() => {
      triggerConfettiCannons();
    }, 4500);

    const canvas = canvasRef.current;
    if (!canvas) return () => clearInterval(confettiInterval);

    const ctx = canvas.getContext('2d');
    if (!ctx) return () => clearInterval(confettiInterval);

    let animationFrameId: number;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const handleResize = () => {
      if (!canvas) return;
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener('resize', handleResize);

    // Particle structure for fireworks
    interface Particle {
      x: number;
      y: number;
      vx: number;
      vy: number;
      color: string;
      alpha: number;
      size: number;
      decay: number;
    }

    let particles: Particle[] = [];

    const createFireworkExplosion = (targetX: number, targetY: number) => {
      const particleCount = 45;
      const baseColor = FESTIVE_COLORS[Math.floor(Math.random() * FESTIVE_COLORS.length)];
      const secondaryColor = FESTIVE_COLORS[Math.floor(Math.random() * FESTIVE_COLORS.length)];

      for (let i = 0; i < particleCount; i++) {
        const angle = (Math.PI * 2 * i) / particleCount + (Math.random() - 0.5) * 0.5;
        const speed = Math.random() * 5.5 + 2.5;
        particles.push({
          x: targetX,
          y: targetY,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          color: Math.random() > 0.4 ? baseColor : secondaryColor,
          alpha: 1,
          size: Math.random() * 3 + 1.8,
          decay: Math.random() * 0.018 + 0.012
        });
      }
    };

    // Auto-spawn fireworks around the screen
    let lastAutoSpawn = Date.now();
    const renderLoop = () => {
      ctx.clearRect(0, 0, width, height);

      const now = Date.now();
      if (now - lastAutoSpawn > 1200) {
        lastAutoSpawn = now;
        const rx = width * 0.15 + Math.random() * (width * 0.7);
        const ry = height * 0.15 + Math.random() * (height * 0.45);
        createFireworkExplosion(rx, ry);
      }

      // Update and draw fireworks particles
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.06; // slight gravity
        p.vx *= 0.98; // atmospheric drag
        p.vy *= 0.98;
        p.alpha -= p.decay;

        if (p.alpha <= 0) {
          particles.splice(i, 1);
          continue;
        }

        ctx.save();
        ctx.globalAlpha = Math.max(0, p.alpha);
        ctx.fillStyle = p.color;
        ctx.shadowBlur = 10;
        ctx.shadowColor = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      animationFrameId = requestAnimationFrame(renderLoop);
    };

    renderLoop();

    // Spawn fireworks on user click anywhere
    const handleCanvasClick = (e: MouseEvent) => {
      createFireworkExplosion(e.clientX, e.clientY);
      triggerConfettiCannons();
      if (soundEnabled) {
        playBirthdayCelebrationChime();
      }
    };
    window.addEventListener('click', handleCanvasClick);

    return () => {
      clearInterval(confettiInterval);
      cancelAnimationFrame(animationFrameId);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('click', handleCanvasClick);
    };
  }, [isOpen, soundEnabled]);

  if (!isOpen || !primaryCelebrant) return null;

  const handleSendReaction = (emoji: string) => {
    setReactionSent(emoji);
    setActiveReactionCount(prev => ({
      ...prev,
      [emoji]: (prev[emoji] || 0) + 1
    }));
    triggerConfettiCannons();
    if (soundEnabled) {
      playBirthdayCelebrationChime();
    }
    setTimeout(() => setReactionSent(null), 2500);
  };

  const handleSendCustomWish = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customWish.trim()) return;
    setWishDelivered(true);
    triggerConfettiCannons();
    if (soundEnabled) {
      playBirthdayCelebrationChime();
    }
    setCustomWish('');
    setTimeout(() => setWishDelivered(false), 3500);
  };

  // Generate 16 floating balloon elements with staggered CSS properties
  const balloons = [
    { color: '#ef4444', left: '6%', delay: '0s', dur: '9s', size: 54 },
    { color: '#06b6d4', left: '14%', delay: '2s', dur: '11s', size: 62 },
    { color: '#f59e0b', left: '22%', delay: '4s', dur: '10s', size: 48 },
    { color: '#ec4899', left: '30%', delay: '1s', dur: '12s', size: 58 },
    { color: '#8b5cf6', left: '42%', delay: '3.5s', dur: '9.5s', size: 52 },
    { color: '#10b981', left: '55%', delay: '0.8s', dur: '10.5s', size: 60 },
    { color: '#3b82f6', left: '66%', delay: '2.5s', dur: '11.5s', size: 50 },
    { color: '#f97316', left: '76%', delay: '1.2s', dur: '8.8s', size: 56 },
    { color: '#eab308', left: '85%', delay: '3s', dur: '10.2s', size: 54 },
    { color: '#06b6d4', left: '92%', delay: '4.5s', dur: '9.2s', size: 46 },
    { color: '#a855f7', left: '18%', delay: '5s', dur: '12.5s', size: 56 },
    { color: '#ef4444', left: '48%', delay: '6s', dur: '11s', size: 64 },
    { color: '#10b981', left: '80%', delay: '5.5s', dur: '10s', size: 52 }
  ];

  return (
    <div className="fixed inset-0 z-[99999] flex items-center justify-center p-3 sm:p-6 overflow-hidden">
      {/* Dark Ambient Backdrop with animated glow */}
      <div 
        className="fixed inset-0 bg-slate-950/90 backdrop-blur-md transition-opacity duration-300"
        onClick={onClose}
      />

      {/* HTML5 Canvas for Fireworks particle animations */}
      <canvas 
        ref={canvasRef} 
        className="fixed inset-0 pointer-events-none z-[100000]"
      />

      {/* Floating Animated Balloons Layer */}
      <div className="fixed inset-0 pointer-events-none z-[100001] overflow-hidden">
        {balloons.map((b, idx) => (
          <div
            key={idx}
            className="absolute -bottom-24 animate-float-balloon pointer-events-auto cursor-pointer transition hover:scale-110"
            style={{
              left: b.left,
              animationDelay: b.delay,
              animationDuration: b.dur
            }}
            onClick={(e) => {
              e.stopPropagation();
              triggerConfettiCannons();
              if (soundEnabled) playBirthdayCelebrationChime();
            }}
            title="Click to pop celebration confetti!"
          >
            {/* Balloon Body with 3D radial gloss highlight */}
            <div
              className="rounded-full shadow-2xl relative"
              style={{
                width: `${b.size}px`,
                height: `${b.size * 1.25}px`,
                background: `radial-gradient(circle at 35% 30%, #ffffff 0%, ${b.color} 55%, #000000 100%)`,
                boxShadow: `0 10px 25px -5px ${b.color}80`
              }}
            >
              {/* Gloss shine reflection */}
              <div className="absolute top-2 left-2 w-3.5 h-4.5 rounded-full bg-white/40 blur-[0.5px] rotate-[-20deg]" />
              
              {/* Bottom knot */}
              <div 
                className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-2.5 h-2 rounded-sm"
                style={{ backgroundColor: b.color }}
              />
              {/* String */}
              <div className="absolute top-full left-1/2 -translate-x-1/2 w-[1.5px] h-14 bg-slate-400/60 rotate-[2deg] origin-top" />
            </div>
          </div>
        ))}
      </div>

      {/* Main Celebration Dialog Card */}
      <div 
        className="relative z-[100002] w-full max-w-xl max-h-[92vh] overflow-y-auto bg-slate-900/95 border-2 border-amber-400/50 rounded-3xl p-5 sm:p-7 shadow-[0_0_60px_rgba(245,158,11,0.25)] backdrop-blur-2xl text-slate-100 flex flex-col space-y-5 animate-in zoom-in-95 duration-300"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Control Bar: Audio & Close */}
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => {
              const next = !soundEnabled;
              setSoundEnabled(next);
              if (next) playBirthdayCelebrationChime();
            }}
            className="flex items-center space-x-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-slate-800/80 border border-slate-700 hover:border-amber-400/50 text-slate-300 transition"
          >
            {soundEnabled ? (
              <>
                <Volume2 className="w-4 h-4 text-amber-400 animate-pulse" />
                <span>Fanfare Sound: On</span>
              </>
            ) : (
              <>
                <VolumeX className="w-4 h-4 text-slate-400" />
                <span>Sound: Muted</span>
              </>
            )}
          </button>

          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={triggerConfettiCannons}
              className="px-3 py-1.5 rounded-full text-xs font-bold bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 transition flex items-center space-x-1 shadow-sm cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              <span>More Fireworks!</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-full bg-slate-800/80 hover:bg-slate-700 text-slate-400 hover:text-white transition"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Celebratory Banner & Glowing Animated Typography */}
        <div className="text-center space-y-3">
          <div className="inline-flex items-center space-x-2 px-4 py-1.5 rounded-full bg-gradient-to-r from-amber-500/20 via-pink-500/20 to-purple-500/20 border border-amber-400/40 text-xs font-black uppercase tracking-widest text-amber-300 shadow-md animate-pulse">
            <PartyPopper className="w-4 h-4 text-amber-400" />
            <span>{getCompanyShortName(company?.name)} Workforce Celebration</span>
            <Cake className="w-4 h-4 text-pink-400" />
          </div>

          {/* Animated Rainbow / Gold Shimmering Header */}
          <div className="relative py-1">
            <h1 className="text-2xl sm:text-4xl font-black tracking-tight bg-gradient-to-r from-amber-300 via-pink-400 to-cyan-300 bg-clip-text text-transparent drop-shadow-[0_2px_15px_rgba(245,158,11,0.4)] animate-shimmer">
              {isSelfCelebration 
                ? `HAPPY BIRTHDAY TO YOU!` 
                : `TODAY'S BIRTHDAY CELEBRATION!`}
            </h1>
            <p className="text-xs sm:text-sm font-semibold text-slate-300 mt-1">
              {isSelfCelebration 
                ? `Management & All Colleagues wish you Joy, Good Health, and Continued Success!`
                : `Join us in wishing our valued team member a wonderful and blessed day!`}
            </p>
          </div>
        </div>

        {/* Celebrant Profile Spotlight Card */}
        <div className="relative overflow-hidden bg-gradient-to-b from-slate-800/90 to-slate-900/90 border border-amber-400/40 rounded-2xl p-5 shadow-inner">
          <div className="flex flex-col sm:flex-row items-center space-y-4 sm:space-y-0 sm:space-x-5 text-center sm:text-left">
            {/* Celebrant Avatar with Glowing Festive Ring */}
            <div className="relative shrink-0">
              <div className="absolute -inset-1.5 rounded-full bg-gradient-to-r from-amber-400 via-pink-500 to-cyan-400 animate-spin-slow opacity-80 blur-[2px]" />
              <div className="relative w-20 h-20 sm:w-24 sm:h-24 rounded-full overflow-hidden border-2 border-amber-300 bg-slate-950 flex items-center justify-center shadow-xl">
                {primaryCelebrant.photoUrl ? (
                  <img 
                    src={primaryCelebrant.photoUrl} 
                    alt={primaryCelebrant.name} 
                    className="w-full h-full object-cover" 
                  />
                ) : (
                  <span className="text-2xl sm:text-3xl font-black text-amber-300">
                    {primaryCelebrant.name?.slice(0, 2).toUpperCase() || 'TC'}
                  </span>
                )}
              </div>
              {/* Party Hat Emoji Badge */}
              <div className="absolute -top-3 -right-2 text-2xl filter drop-shadow-md animate-bounce">
                🥳
              </div>
            </div>

            {/* Celebrant Particulars */}
            <div className="flex-1 min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                <h2 className="text-xl sm:text-2xl font-black text-white tracking-wide truncate">
                  {primaryCelebrant.name}
                </h2>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 border border-amber-500/50 text-amber-300">
                  🎂 Celebrant
                </span>
              </div>

              <p className="text-xs font-semibold text-cyan-300 uppercase tracking-wider">
                {primaryCelebrant.designation || 'Team Member'}
              </p>

              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-4 gap-y-1 text-xs text-slate-300">
                <span className="flex items-center space-x-1">
                  <Building2 className="w-3.5 h-3.5 text-slate-400" />
                  <span>{primaryCelebrant.department || 'Head Office'}</span>
                </span>
                <span className="text-slate-500">•</span>
                <span className="flex items-center space-x-1">
                  <Award className="w-3.5 h-3.5 text-amber-400" />
                  <span>Emp ID: #{primaryCelebrant.empNo}</span>
                </span>
              </div>

              {/* Company Warm Greeting Letter Excerpt */}
              <p className="text-[11px] text-slate-400 italic pt-1 leading-relaxed border-t border-slate-700/60 mt-2">
                &ldquo;On behalf of {company?.name?.trim() || DEFAULT_COMPANY_NAME_EN} (Doha, Qatar), we celebrate your loyalty and contributions. May your special day bring happiness and prosperity.&rdquo;
              </p>
            </div>
          </div>
        </div>

        {/* If multiple employees share a birthday today, show other celebrants too */}
        {allCelebrants.length > 1 && (
          <div className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center space-x-1.5">
              <Cake className="w-3.5 h-3.5 text-pink-400" />
              <span>Also Celebrating Today ({allCelebrants.length} Colleagues):</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {allCelebrants.map(emp => (
                <div 
                  key={emp.id}
                  className={`p-2.5 rounded-xl border flex items-center space-x-2.5 transition ${
                    emp.id === primaryCelebrant.id 
                      ? 'bg-amber-950/40 border-amber-500/50' 
                      : 'bg-slate-800/60 border-slate-700 hover:border-slate-600'
                  }`}
                >
                  <div className="w-8 h-8 rounded-full bg-slate-700 flex items-center justify-center font-bold text-xs text-amber-300">
                    {emp.name.slice(0, 1)}
                  </div>
                  <div className="flex-1 min-w-0 text-left">
                    <p className="text-xs font-bold text-slate-200 truncate">{emp.name}</p>
                    <p className="text-[10px] text-slate-400 truncate">{emp.designation}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Interactive Colleague Birthday Wishes & Reactions */}
        <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-300 flex items-center space-x-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              <span>Send Instant Birthday Reactions:</span>
            </span>
            {reactionSent && (
              <span className="text-[11px] font-bold text-emerald-400 animate-in fade-in flex items-center space-x-1">
                <Check className="w-3.5 h-3.5" />
                <span>Reaction Sent!</span>
              </span>
            )}
          </div>

          {/* Quick Reaction Emoji Pills */}
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
            {Object.entries(activeReactionCount).map(([emoji, count]) => (
              <button
                key={emoji}
                type="button"
                onClick={() => handleSendReaction(emoji)}
                className="flex flex-col items-center justify-center py-2 px-1 rounded-xl bg-slate-800/80 hover:bg-slate-700/80 border border-slate-700 hover:border-amber-400/50 transition transform hover:-translate-y-0.5 active:scale-95 cursor-pointer"
              >
                <span className="text-xl sm:text-2xl">{emoji}</span>
                <span className="text-[10px] font-semibold text-slate-400 mt-1">
                  {count}
                </span>
              </button>
            ))}
          </div>

          {/* Quick Text Greeting Box */}
          {!isSelfCelebration && (
            <form onSubmit={handleSendCustomWish} className="pt-2 flex items-center space-x-2">
              <input
                type="text"
                placeholder={`Write a personal birthday wish to ${primaryCelebrant.name?.split(' ')[0]}...`}
                value={customWish}
                onChange={(e) => setCustomWish(e.target.value)}
                className="flex-1 bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-amber-400 transition"
              />
              <button
                type="submit"
                disabled={!customWish.trim()}
                className="bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-bold px-3.5 py-2 rounded-xl text-xs transition flex items-center space-x-1.5 cursor-pointer shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Wish</span>
              </button>
            </form>
          )}

          {wishDelivered && (
            <p className="text-[11px] text-emerald-400 font-semibold text-center animate-in fade-in">
              🎉 Your warm birthday wish has been delivered to {primaryCelebrant.name}!
            </p>
          )}
        </div>

        {/* Action Button: Continue to Workspace */}
        <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-3">
          <p className="text-[11px] text-slate-400 text-center sm:text-left">
            Qatar Labour Law No. 14 • Employee Well-Being & Workplace Celebrations
          </p>

          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 via-pink-500 to-purple-600 hover:from-amber-400 hover:to-purple-500 text-white font-extrabold text-xs uppercase tracking-wider shadow-lg shadow-amber-950/50 transition cursor-pointer"
          >
            {isSelfCelebration ? 'Thank You! Enter My Workspace' : 'Continue to HRMIS'}
          </button>
        </div>
      </div>

      {/* Tailwind and CSS Keyframe Styles for Floating Balloons and Shimmering Title */}
      <style>{`
        @keyframes floatBalloon {
          0% {
            transform: translateY(0) rotate(0deg);
            opacity: 0;
          }
          10% {
            opacity: 0.95;
          }
          50% {
            transform: translateY(-50vh) rotate(6deg);
          }
          75% {
            transform: translateY(-75vh) rotate(-6deg);
          }
          95% {
            opacity: 0.95;
          }
          100% {
            transform: translateY(-115vh) rotate(4deg);
            opacity: 0;
          }
        }
        .animate-float-balloon {
          animation: floatBalloon linear infinite;
        }
        @keyframes shimmer {
          0% { background-position: 0% 50%; }
          50% { background-position: 100% 50%; }
          100% { background-position: 0% 50%; }
        }
        .animate-shimmer {
          background-size: 200% auto;
          animation: shimmer 4s ease infinite;
        }
        @keyframes spinSlow {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        .animate-spin-slow {
          animation: spinSlow 8s linear infinite;
        }
      `}</style>
    </div>
  );
};
