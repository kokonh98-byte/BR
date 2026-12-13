import React, { useEffect, useState } from 'react';
import { CheckCircle2, CreditCard, ExternalLink, ShieldCheck } from 'lucide-react';
import type { PayPalPublicConfig, PremShopItem, UserProfile } from '../types/game';
import { apiFetch } from '../utils/api';
import { sound } from '../utils/sound';

interface Props {
  user: UserProfile;
  token?: string;
  onClose: () => void;
  onUpdateUser: (u: UserProfile) => void;
}

export const PremShopModal: React.FC<Props> = ({ token, onClose, onUpdateUser }) => {
  const [items, setItems] = useState<PremShopItem[]>([]);
  const [config, setConfig] = useState<PayPalPublicConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [activeOrder, setActiveOrder] = useState<{
    orderId: string;
    item: PremShopItem;
    approveUrl: string;
    amountStr: string;
    currency: string;
  } | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      apiFetch<{ items: PremShopItem[] }>('/api/prem/items').catch(() => ({ items: [] })),
      apiFetch<{ config: PayPalPublicConfig }>('/api/prem/config').catch(() => ({ config: null })),
    ])
      .then(([it, cfg]) => {
        if (it.items) setItems(it.items);
        if (cfg?.config) setConfig(cfg.config);
      })
      .finally(() => setLoading(false));
  }, []);

  const authToken = token || (() => {
    try {
      return sessionStorage.getItem('ballrun_token') || '';
    } catch {
      return '';
    }
  })();

  const handleStartOrder = async (item: PremShopItem) => {
    setBusy(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const order = await apiFetch<{
        orderId: string;
        approveUrl: string;
        amountStr: string;
        currency: string;
      }>('/api/prem/paypal/create-order', {
        method: 'POST',
        token: authToken,
        body: { itemId: item.id },
      });
      setActiveOrder({
        orderId: order.orderId,
        item,
        approveUrl: order.approveUrl || '',
        amountStr: order.amountStr,
        currency: order.currency || 'USD',
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Checkout failed');
    } finally {
      setBusy(false);
    }
  };

  const handleCaptureOrder = async () => {
    if (!activeOrder) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<{ success: boolean; user: UserProfile; item: PremShopItem }>(
        '/api/prem/paypal/capture-order',
        {
          method: 'POST',
          token: authToken,
          body: { orderId: activeOrder.orderId },
        },
      );
      if (res.user) {
        onUpdateUser(res.user);
        setSuccessMsg(`Successfully purchased "${activeOrder.item.name}" via PayPal!`);
        sound.victory();
      }
      setActiveOrder(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'PayPal capture failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
      <div className="w-full max-w-2xl rounded-3xl bg-slate-950 border-2 border-sky-400/60 p-6 shadow-2xl text-white relative">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 w-9 h-9 rounded-full bg-slate-800 hover:bg-slate-700 flex items-center justify-center text-slate-300 font-bold cursor-pointer"
        >
          ✕
        </button>

        <div className="flex items-center gap-3 mb-4">
          <div className="w-12 h-12 rounded-2xl bg-[#0070ba]/25 border border-sky-400 flex items-center justify-center">
            <ShieldCheck className="w-6 h-6 text-sky-300" />
          </div>
          <div>
            <h2 className="text-2xl font-black font-display text-sky-300">
              {config?.merchantLabel || 'Prem Shop'} (PayPal)
            </h2>
            <p className="text-xs text-slate-400">
              Instant rewards powered by server-verified PayPal checkout ({config?.mode?.toUpperCase() || 'SANDBOX'}).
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

        {activeOrder && (
          <div className="mb-4 rounded-2xl bg-slate-900 border-2 border-[#0070ba] p-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="text-sky-300">Order {activeOrder.orderId}</span>
              <span className="text-emerald-300">${activeOrder.amountStr} {activeOrder.currency}</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {activeOrder.approveUrl && (
                <a
                  href={activeOrder.approveUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 py-2 px-3 rounded-xl bg-[#0070ba] text-white text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <ExternalLink className="w-4 h-4" /> 1. Approve in PayPal
                </a>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={handleCaptureOrder}
                className="flex-1 py-2 px-3 rounded-xl bg-emerald-500 text-slate-950 text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" /> {busy ? 'Processing...' : 'Confirm & Claim'}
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
                className="rounded-2xl bg-slate-900 border border-slate-800 p-4 flex flex-col justify-between hover:border-sky-400/50 transition-all"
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
                    onClick={() => handleStartOrder(item)}
                    className="px-4 py-2 rounded-xl bg-[#0070ba] hover:bg-[#003087] text-white font-display text-xs font-extrabold shadow cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                  >
                    <CreditCard className="w-3.5 h-3.5" /> PayPal Buy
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
