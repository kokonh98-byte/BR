import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Lock, Palette, Sparkles, UserPlus } from 'lucide-react';
import { apiFetch } from '../utils/api';
import { drawScenery } from '../utils/drawScenery';
import { sound } from '../utils/sound';
import type { PublicAuthConfig, UserProfile } from '../types/game';

interface AuthScreenProps {
  onSuccess: (token: string, user: UserProfile) => void;
}

const STARTER_COLORS = [
  { id: 'ember', label: 'Red', gradient: 'from-[#ff4d3d] to-[#c80000]' },
  { id: 'sky', label: 'Blue', gradient: 'from-[#4da6ff] to-[#0033cc]' },
  { id: 'lime', label: 'Green', gradient: 'from-[#6dff4f] to-[#11a800]' },
  { id: 'classic', label: 'Gold', gradient: 'from-[#fff15c] to-[#d9a800]' },
  { id: 'snow', label: 'White', gradient: 'from-[#ffffff] to-[#cbd5e1]' },
];

export function AuthScreen({ onSuccess }: AuthScreenProps) {
  const [step, setStep] = useState<'color' | 'register' | 'login'>('color');
  const [starterSkin, setStarterSkin] = useState('ember');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [referralCode, setReferralCode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [authConfig, setAuthConfig] = useState<PublicAuthConfig>({
    registrationEnabled: true,
    guestEnabled: true,
    maintenanceMode: false,
  });
  const bgRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const ref = (params.get('ref') || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24);
      if (ref) {
        setReferralCode(ref);
        setStep('register');
      }
    } catch {
      // ignore URL parse issues
    }
  }, []);

  useEffect(() => {
    apiFetch<PublicAuthConfig>('/api/auth/config')
      .then(cfg => {
        if (cfg && typeof cfg === 'object') {
          setAuthConfig({
            registrationEnabled: cfg.registrationEnabled !== false,
            guestEnabled: cfg.guestEnabled !== false,
            maintenanceMode: Boolean(cfg.maintenanceMode),
          });
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const cv = bgRef.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    let raf = 0;
    let tick = 0;
    const loop = () => {
      tick += 0.55;
      const dpr = window.devicePixelRatio || 1;
      const w = cv.clientWidth || window.innerWidth;
      const h = cv.clientHeight || window.innerHeight;
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
        cv.width = Math.round(w * dpr);
        cv.height = Math.round(h * dpr);
      }
      ctx.save();
      ctx.scale(dpr, dpr);
      drawScenery(ctx, w, h, 'default', tick, 'menu');
      ctx.restore();
      raf = requestAnimationFrame(loop);
    };
    loop();
    return () => cancelAnimationFrame(raf);
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const endpoint = step === 'login' ? '/api/login' : '/api/register';
      const body =
        step === 'login'
          ? { username, password }
          : {
              username,
              email,
              password,
              starterSkin,
              ...(referralCode.trim() ? { referralCode: referralCode.trim().toUpperCase() } : {}),
            };
      const res = await apiFetch<{ token: string; user: UserProfile; referralApplied?: boolean; referralMessage?: string }>(
        endpoint,
        {
          method: 'POST',
          body,
        },
      );
      sound.buy();
      onSuccess(res.token, res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  }

  async function handleGuest() {
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: UserProfile }>('/api/guest', {
        method: 'POST',
        body: { starterSkin },
      });
      sound.click();
      onSuccess(res.token, res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Guest login failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative w-screen h-dvh overflow-y-auto overflow-x-hidden game-scroll flex flex-col items-center justify-center p-3 sm:p-4">
      <canvas ref={bgRef} className="fixed inset-0 w-full h-full pointer-events-none" />
      <div className="fixed inset-0 bg-slate-950/35 backdrop-blur-[2px] pointer-events-none" />

      <div className="relative z-10 w-full max-w-[440px] my-auto flex flex-col items-center py-2">
        {/* Title Banner */}
        <div className="text-center mb-3 sm:mb-5 [@media(max-height:500px)]:mb-2">
          <h1 className="font-display text-4xl sm:text-6xl [@media(max-height:500px)]:text-4xl font-bold tracking-tight -rotate-1">
            <span className="text-white text-outline-lg">Ball</span>{' '}
            <span className="text-amber-400 text-outline-lg">Run</span>
          </h1>
          <p className="text-xs font-bold text-white/90 text-outline-sm mt-0.5">
            Developed by kokohack
          </p>
        </div>

        {/* Glossy Dark-Blue Card */}
        <div className="w-full rounded-2xl bg-[#101622]/95 border-[3px] border-[#0ea5e9] p-1.5 shadow-[0_20px_50px_rgba(0,0,0,0.65)]">
          {/* Glossy Blue Header Strip */}
          <div className="rounded-xl bg-gradient-to-b from-[#38bdf8] via-[#0284c7] to-[#0369a1] border border-sky-300/40 px-4 py-2 sm:py-2.5 flex items-center gap-3 shadow-inner">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-slate-950/40 border border-white/25 flex items-center justify-center text-amber-300 shrink-0">
              {step === 'color' ? (
                <Palette className="w-5 h-5" />
              ) : step === 'login' ? (
                <Lock className="w-5 h-5" />
              ) : (
                <UserPlus className="w-5 h-5" />
              )}
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-white text-outline-sm">
              {step === 'color'
                ? 'Hey there!'
                : step === 'login'
                  ? 'Login'
                  : 'Create Account'}
            </h2>
          </div>

          <div className="p-3.5 sm:p-5 [@media(max-height:500px)]:p-3 text-white">
          {/* STEP 1: SELECT STARTER COLOR */}
          {step === 'color' && (
            <div className="space-y-5 text-center">
              <div>
                <p className="font-display text-lg font-bold text-slate-100 leading-snug">
                  You are joining for the first time!
                  <br />
                  Please select your color!
                </p>
              </div>

              <div className="flex items-center justify-center gap-3">
                {STARTER_COLORS.map(c => {
                  const selected = starterSkin === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      title={c.label}
                      onClick={() => {
                        sound.click();
                        setStarterSkin(c.id);
                      }}
                      className={`relative w-13 h-13 rounded-xl bg-gradient-to-b ${c.gradient} border-[3px] transition-all cursor-pointer ${
                        selected
                          ? 'border-white scale-110 ring-4 ring-sky-400/70 shadow-lg'
                          : 'border-slate-900 opacity-85 hover:opacity-100 hover:scale-105'
                      }`}
                    >
                      <span className="absolute inset-x-1 top-1 h-3 rounded-full bg-white/35 pointer-events-none" />
                    </button>
                  );
                })}
              </div>

              {authConfig.maintenanceMode && (
                <div className="rounded-xl bg-rose-950/75 border border-rose-400/70 px-3 py-2 text-xs font-bold text-rose-200">
                  Server is currently in Maintenance Mode. Please try again shortly.
                </div>
              )}

              <div className={authConfig.guestEnabled ? 'grid grid-cols-2 gap-2.5 pt-1' : 'pt-1'}>
                <button
                  type="button"
                  onClick={() => {
                    sound.click();
                    setError('');
                    setStep('register');
                  }}
                  className={`arcade-btn h-11 rounded-xl bg-gradient-to-b from-[#38bdf8] to-[#0284c7] border-2 border-slate-950 font-display text-base font-bold text-white shadow cursor-pointer flex items-center justify-center gap-2 ${
                    authConfig.guestEnabled ? '' : 'w-full text-lg tracking-wide'
                  }`}
                >
                  <UserPlus className="w-4 h-4" />
                  <span>{authConfig.guestEnabled ? 'Sign Up' : 'Sign Up & Play'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                {authConfig.guestEnabled && (
                  <button
                    type="button"
                    disabled={loading}
                    onClick={handleGuest}
                    className="arcade-btn h-11 rounded-xl bg-gradient-to-b from-amber-300 to-amber-500 border-2 border-slate-950 font-display text-base font-bold text-slate-950 shadow cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>Quick Guest</span>
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  sound.click();
                  setError('');
                  setStep('login');
                }}
                className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-400 hover:text-sky-300 transition-colors cursor-pointer"
              >
                <span>I already have an account</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* STEP 2 & 3: LOGIN / REGISTER */}
          {(step === 'login' || step === 'register') && (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              {step === 'register' && (
                <div className="flex items-center justify-between bg-slate-900/90 border border-slate-700 rounded-xl px-3.5 py-2">
                  <span className="text-xs font-bold text-slate-300">Starter Cube Color:</span>
                  <div className="flex items-center gap-1.5">
                    {STARTER_COLORS.map(c => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => { sound.click(); setStarterSkin(c.id); }}
                        className={`w-6 h-6 rounded-md bg-gradient-to-b ${c.gradient} border-2 cursor-pointer ${
                          starterSkin === c.id ? 'border-white scale-110' : 'border-slate-800 opacity-60'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">Nickname:</label>
                <input
                  type="text"
                  value={username}
                  onChange={e => setUsername(e.target.value)}
                  placeholder="Enter nickname (3-16 chars)"
                  required
                  className="w-full px-3.5 py-2.5 rounded-xl border-2 border-sky-400/70 bg-slate-100 text-slate-950 font-bold text-sm focus:outline-none focus:border-sky-300"
                />
              </div>

              {step === 'register' && (
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">E-mail:</label>
                  <input
                    type="email"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    required
                    className="w-full px-3.5 py-2.5 rounded-xl border-2 border-sky-400/70 bg-slate-100 text-slate-950 font-bold text-sm focus:outline-none focus:border-sky-300"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">Password:</label>
                <input
                  type="password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  className="w-full px-3.5 py-2.5 rounded-xl border-2 border-sky-400/70 bg-slate-100 text-slate-950 font-bold text-sm focus:outline-none focus:border-sky-300"
                />
              </div>

              {step === 'register' && (
                <div>
                  <label className="block text-xs font-bold text-amber-300 mb-1">
                    Invite / Referral Code (optional):
                  </label>
                  <input
                    type="text"
                    value={referralCode}
                    onChange={e =>
                      setReferralCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24))
                    }
                    placeholder="e.g. KOKO4F2A"
                    className="w-full px-3.5 py-2 rounded-xl border-2 border-amber-400/70 bg-slate-100 text-slate-950 font-num font-bold text-sm focus:outline-none focus:border-amber-300"
                  />
                </div>
              )}

              {error && (
                <p className="text-xs font-bold text-rose-300 bg-rose-950/60 border border-rose-500/60 rounded-lg px-3 py-2">
                  {error}
                </p>
              )}

              <div className="flex items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    sound.click();
                    setError('');
                    setStep('color');
                  }}
                  className="inline-flex items-center gap-1 text-xs font-bold text-slate-400 hover:text-white cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back</span>
                </button>

                <button
                  type="submit"
                  disabled={loading}
                  className="arcade-btn px-7 h-11 rounded-xl bg-gradient-to-b from-[#38bdf8] to-[#0284c7] border-2 border-sky-200/40 text-white font-display text-lg font-bold shadow-lg cursor-pointer disabled:opacity-60"
                >
                  {loading ? '...' : step === 'login' ? 'LOGIN' : 'START PLAYING'}
                </button>
              </div>
            </form>
          )}
          </div>
        </div>
      </div>
    </div>
  );
}
