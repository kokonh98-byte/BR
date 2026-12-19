import React, { useEffect, useState } from 'react';
import { CheckCircle2, CreditCard, ExternalLink, ShieldCheck, Sparkles } from 'lucide-react';
import { getEffectiveAvatarFrames, isUserFrameOwned, subscribeCatalog } from '../data/catalog';
import type { CustomAvatarFrameDef, PremShopItem, StripePublicConfig, UserProfile } from '../types/game';
import { apiFetch } from '../utils/api';
import { sound } from '../utils/sound';
import { useSpringClose } from '../hooks/useSpringClose';

interface Props {
  user: UserProfile;
  token?: string;
  onClose: () => void;
  onUpdateUser: (u: UserProfile) => void;
}

export const PremShopModal: React.FC<Props> = ({ user, token, onClose, onUpdateUser }) => {
  const { handleClose, backdropClass, panelClass } = useSpringClose(onClose);
  const [tab, setTab] = useState<'bundles' | 'frames'>('bundles');
  const [frames, setFrames] = useState<CustomAvatarFrameDef[]>(() => getEffectiveAvatarFrames());
  const [items, setItems] = useState<PremShopItem[]>([]);
  const [config, setConfig] = useState<StripePublicConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => subscribeCatalog(() => setFrames(getEffectiveAvatarFrames())), []);
  const [activeSession, setActiveSession] = useState<{
    sessionId: string;
    item: PremShopItem;
    checkoutUrl: string;
    isDemo: boolean;
    amountStr: string;
    currency: string;
  } | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const authToken = token || (() => {
    try {
      return sessionStorage.getItem('ballrun_token') || '';
    } catch {
      return '';
    }
  })();

  useEffect(() => {
    Promise.all([
      apiFetch<{ items: PremShopItem[] }>('/api/prem/items').catch(() => ({ items: [] })),
      apiFetch<{ config: StripePublicConfig }>('/api/prem/config').catch(() => ({ config: null })),
    ])
      .then(([it, cfg]) => {
        if (it.items) setItems(it.items);
        if (cfg?.config) setConfig(cfg.config);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!authToken || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const returnedSessionId = params.get('stripe_session_id');
    if (!returnedSessionId) return;

    window.history.replaceState({}, document.title, window.location.pathname);
    setBusy(true);
    apiFetch<{ success: boolean; user: UserProfile; item?: PremShopItem }>(
      '/api/prem/stripe/verify-session',
      {
        method: 'POST',
        token: authToken,
        body: { sessionId: returnedSessionId },
      },
    )
      .then(res => {
        if (res.user) {
          onUpdateUser(res.user);
          setSuccessMsg(
            `Stripe payment confirmed! Unlocked "${res.item?.name || 'Prem Bundle'}"!`,
          );
          sound.victory();
        }
      })
      .catch(err => {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to verify Stripe payment');
      })
      .finally(() => setBusy(false));
  }, [authToken, onUpdateUser]);

  const handleStartCheckout = async (item: PremShopItem) => {
    setBusy(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const session = await apiFetch<{
        sessionId: string;
        checkoutUrl: string;
        isDemo: boolean;
        amountStr: string;
        currency: string;
      }>('/api/prem/stripe/create-session', {
        method: 'POST',
        token: authToken,
        body: { itemId: item.id },
      });
      setActiveSession({
        sessionId: session.sessionId,
        item,
        checkoutUrl: session.checkoutUrl || '',
        isDemo: Boolean(session.isDemo),
        amountStr: session.amountStr,
        currency: session.currency || 'USD',
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Stripe Checkout failed');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifySession = async () => {
    if (!activeSession) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<{ success: boolean; user: UserProfile; item: PremShopItem }>(
        '/api/prem/stripe/verify-session',
        {
          method: 'POST',
          token: authToken,
          body: { sessionId: activeSession.sessionId },
        },
      );
      if (res.user) {
        onUpdateUser(res.user);
        setSuccessMsg(`Successfully purchased "${activeSession.item.name}" via Stripe!`);
        sound.victory();
      }
      setActiveSession(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Stripe payment verification failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={`fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 ${backdropClass}`}
      onClick={handleClose}
    >
      <div
        className={`w-full max-w-2xl rounded-3xl bg-slate-950 border-2 border-indigo-400/60 p-6 shadow-2xl text-white relative ${panelClass}`}
        onClick={e => e.stopPropagation()}
      >
        <button
          onClick={() => {
            sound.click();
            handleClose();
          }}
          className="absolute top-4 right-4 w-9 h-9 rounded-full bg-slate-800 hover:bg-slate-700 flex items-center justify-center text-slate-300 font-bold cursor-pointer"
        >
          ✕
        </button>

        <div className="flex flex-wrap items-center justify-between gap-3 mb-4 pr-10">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-[#635bff]/25 border border-indigo-400 flex items-center justify-center shrink-0">
              {tab === 'frames' ? <Sparkles className="w-6 h-6 text-amber-300" /> : <ShieldCheck className="w-6 h-6 text-indigo-300" />}
            </div>
            <div>
              <h2 className="text-2xl font-black font-display text-indigo-300">
                {config?.merchantLabel || 'Prem Shop'}
              </h2>
              <p className="text-xs text-slate-400">
                {tab === 'frames'
                  ? 'Unlock & equip exclusive Avatar Frames with BC (TC) or Gold!'
                  : `Instant rewards powered by server-verified Stripe Checkout (${config?.mode?.toUpperCase() || 'TEST'}).`}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 bg-slate-900 p-1 rounded-xl border border-slate-800">
            <button
              type="button"
              onClick={() => { sound.tab(); setTab('bundles'); setErrorMsg(null); setSuccessMsg(null); }}
              className={`px-3 py-1.5 rounded-lg text-xs font-display font-bold cursor-pointer transition ${
                tab === 'bundles' ? 'bg-[#635bff] text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              💳 Bundles
            </button>
            <button
              type="button"
              onClick={() => { sound.tab(); setTab('frames'); setErrorMsg(null); setSuccessMsg(null); }}
              className={`px-3 py-1.5 rounded-lg text-xs font-display font-bold cursor-pointer transition ${
                tab === 'frames' ? 'bg-amber-400 text-slate-950' : 'text-slate-400 hover:text-white'
              }`}
            >
              ✨ Avatar Frames
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="mb-4 p-3 rounded-xl bg-red-500/20 border border-red-400 text-xs font-bold text-red-200 text-center">
            {errorMsg}
          </div>
        )}

        {successMsg && (
          <div className="mb-4 p-3 rounded-xl bg-emerald-500/20 border border-emerald-400 text-sm font-bold text-emerald-200 text-center">
            {successMsg}
          </div>
        )}

        {activeSession && (
          <div className="mb-4 rounded-2xl bg-slate-900 border-2 border-[#635bff] p-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="text-indigo-300 truncate">Session {activeSession.sessionId}</span>
              <span className="text-emerald-300 shrink-0">${activeSession.amountStr} {activeSession.currency}</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {activeSession.checkoutUrl && (
                <a
                  href={activeSession.checkoutUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 py-2 px-3 rounded-xl bg-[#635bff] hover:bg-[#5249e8] text-white text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <ExternalLink className="w-4 h-4" /> 1. Pay with Stripe
                </a>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={handleVerifySession}
                className="flex-1 py-2 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />{' '}
                {busy
                  ? 'Verifying...'
                  : activeSession.checkoutUrl
                    ? '2. Verify & Claim Bundle'
                    : 'Confirm Test Stripe Purchase'}
              </button>
            </div>
          </div>
        )}

        {tab === 'frames' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 max-h-[58vh] overflow-y-auto pr-1 game-scroll">
            {frames.map(f => {
              const owned = isUserFrameOwned(user, f.id);
              const equipped = (user.avatarFrame || 'classic').toLowerCase() === f.id.toLowerCase();
              const buyFrame = async () => {
                setBusy(true);
                setErrorMsg(null);
                setSuccessMsg(null);
                try {
                  const res = await apiFetch<{ user: UserProfile; alreadyOwned?: boolean }>('/api/frames/buy', {
                    method: 'POST',
                    token: authToken,
                    body: { frameId: f.id },
                  });
                  if (res.user) onUpdateUser(res.user);
                  sound.buy();
                  setSuccessMsg(res.alreadyOwned ? `Equipped "${f.name}"!` : `Unlocked & equipped "${f.name}"!`);
                } catch (err) {
                  sound.errorBuzz();
                  setErrorMsg(err instanceof Error ? err.message : 'Could not purchase frame.');
                } finally {
                  setBusy(false);
                }
              };
              return (
                <div
                  key={f.id}
                  className={`rounded-2xl bg-slate-900 border p-3.5 flex items-center gap-3 ${
                    equipped ? 'border-amber-400 shadow-[0_0_16px_rgba(251,191,36,0.28)]' : 'border-slate-800 hover:border-slate-600'
                  }`}
                >
                  <div
                    className={`w-14 h-14 rounded-2xl bg-slate-800 shrink-0 flex items-center justify-center overflow-hidden ${f.ringClass || 'border-[3px]'}`}
                    style={
                      !f.ringClass
                        ? {
                            borderColor: f.borderColor || '#38bdf8',
                            boxShadow: f.glowColor ? `0 0 14px ${f.glowColor}` : undefined,
                          }
                        : undefined
                    }
                  >
                    {f.imageUrl ? (
                      <img src={f.imageUrl} alt={f.name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-xl">✨</span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-1.5">
                      <span className="font-display font-extrabold text-sm text-white truncate">{f.name}</span>
                      {f.badgeText && (
                        <span className="px-1.5 py-0.5 rounded bg-fuchsia-500/25 text-fuchsia-200 text-[9px] font-bold uppercase">
                          {f.badgeText}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400 truncate">{f.desc || 'Exclusive profile frame'}</p>
                    <div className="pt-1 flex items-center justify-between gap-2">
                      <span className="font-num text-xs font-extrabold text-amber-300">
                        {owned
                          ? equipped
                            ? 'EQUIPPED'
                            : 'OWNED'
                          : f.notForSale
                            ? 'NOT FOR SALE'
                            : `${f.price} ${f.currency === 'gold' ? 'Gold' : 'BC (TC)'}`}
                      </span>
                      <button
                        type="button"
                        disabled={busy || equipped || (!owned && f.notForSale)}
                        onClick={buyFrame}
                        className={`px-3 py-1 rounded-lg font-display text-[11px] font-extrabold cursor-pointer disabled:opacity-50 ${
                          equipped
                            ? 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-300'
                            : owned
                              ? 'bg-sky-500 hover:bg-sky-400 text-slate-950'
                              : 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                        }`}
                      >
                        {equipped ? 'Active' : owned ? 'Equip' : 'Buy'}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : loading ? (
          <div className="py-12 text-center text-slate-400 text-sm">Loading Premium Catalog...</div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-h-[58vh] overflow-y-auto pr-1 game-scroll">
            {items.map(item => (
              <div
                key={item.id}
                className="rounded-2xl bg-slate-900 border border-slate-800 p-4 flex flex-col justify-between hover:border-indigo-400/50 transition-all"
              >
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-display font-extrabold text-base text-amber-300">{item.name}</span>
                    {item.badge && (
                      <span className="px-2 py-0.5 rounded-md bg-amber-500/25 border border-amber-400/40 text-[10px] font-bold text-amber-300 uppercase">
                        {item.badge}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-300 mb-4">{item.description}</p>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-slate-800">
                  <span className="font-num font-extrabold text-lg text-emerald-300">
                    ${Number(item.priceUsd).toFixed(2)} {config?.currency || 'USD'}
                  </span>
                  <button
                    disabled={busy || config?.enabled === false}
                    onClick={() => handleStartCheckout(item)}
                    className="px-4 py-2 rounded-xl bg-[#635bff] hover:bg-[#5249e8] text-white font-display text-xs font-extrabold shadow cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                  >
                    <CreditCard className="w-3.5 h-3.5" /> Pay with Stripe
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="mt-5 text-center">
          <button
            onClick={onClose}
            className="px-6 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 font-display text-xs font-bold text-slate-300 cursor-pointer"
          >
            Close Shop
          </button>
        </div>
      </div>
    </div>
  );
};
