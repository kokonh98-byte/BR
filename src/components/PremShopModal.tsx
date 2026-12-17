import React, { useEffect, useState } from 'react';
import { CheckCircle2, CreditCard, ExternalLink, ShieldCheck } from 'lucide-react';
import type { PremShopItem, StripePublicConfig, UserProfile } from '../types/game';
import { apiFetch } from '../utils/api';
import { sound } from '../utils/sound';
import { useSpringClose } from '../hooks/useSpringClose';

interface Props {
  user: UserProfile;
  token?: string;
  onClose: () => void;
  onUpdateUser: (u: UserProfile) => void;
}

export const PremShopModal: React.FC<Props> = ({ token, onClose, onUpdateUser }) => {
  const { handleClose, backdropClass, panelClass } = useSpringClose(onClose);
  const [items, setItems] = useState<PremShopItem[]>([]);
  const [config, setConfig] = useState<StripePublicConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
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

        <div className="flex items-center gap-3 mb-4">
          <div className="w-12 h-12 rounded-2xl bg-[#635bff]/25 border border-indigo-400 flex items-center justify-center">
            <ShieldCheck className="w-6 h-6 text-indigo-300" />
          </div>
          <div>
            <h2 className="text-2xl font-black font-display text-indigo-300">
              {config?.merchantLabel || 'Prem Shop'} (Stripe)
            </h2>
            <p className="text-xs text-slate-400">
              Instant rewards powered by server-verified Stripe Checkout ({config?.mode?.toUpperCase() || 'TEST'}).
            </p>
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

        {loading ? (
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
