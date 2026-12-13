import React, { useEffect, useState } from 'react';
import type { PremShopItem, UserProfile } from '../types/game';
import { apiFetch } from '../utils/api';
import { sound } from '../utils/sound';

interface Props {
  user: UserProfile;
  onClose: () => void;
  onUpdateUser: (u: UserProfile) => void;
}

export const PremShopModal: React.FC<Props> = ({ user, onClose, onUpdateUser }) => {
  const [items, setItems] = useState<PremShopItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [purchasingId, setPurchasingId] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{ items: PremShopItem[] }>('/api/prem/items')
      .then(res => {
        if (res.items) setItems(res.items);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const handlePurchase = async (item: PremShopItem) => {
    setPurchasingId(item.id);
    setErrorMsg(null);
    setSuccessMsg(null);

    // Simulate secure PayPal checkout popup / verification flow
    setTimeout(async () => {
      try {
        const res = await apiFetch<{ success: boolean; user: UserProfile; item: PremShopItem; error?: string }>(
          '/api/prem/purchase',
          {
            method: 'POST',
            body: JSON.stringify({ itemId: item.id }),
          }
        );
        setPurchasingId(null);
        if (res.error) {
          setErrorMsg(res.error);
        } else if (res.user) {
          onUpdateUser(res.user);
          setSuccessMsg(`Successfully purchased "${item.name}" via PayPal! Rewards credited.`);
          sound.tradeComplete();
        }
      } catch (err) {
        setPurchasingId(null);
        setErrorMsg(err instanceof Error ? err.message : 'Checkout failed');
      }
    }, 1500);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
      <div className="w-full max-w-2xl rounded-3xl bg-slate-950 border-2 border-amber-400/60 p-6 shadow-2xl text-white relative animate-in fade-in zoom-in duration-200">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 w-9 h-9 rounded-full bg-slate-800 hover:bg-slate-700 flex items-center justify-center text-slate-300 font-bold cursor-pointer"
        >
          ✕
        </button>

        <div className="flex items-center gap-3 mb-5">
          <div className="w-12 h-12 rounded-2xl bg-amber-500/20 border border-amber-400 flex items-center justify-center text-2xl">
            💎
          </div>
          <div>
            <h2 className="text-2xl font-black font-display text-amber-300">Prem Shop (PayPal Checkout)</h2>
            <p className="text-xs text-slate-400">Upgrade your account instantly with secure PayPal payments.</p>
          </div>
        </div>

        {errorMsg && (
          <div className="mb-4 p-3 rounded-xl bg-red-500/20 border border-red-400 text-xs font-bold text-red-200 text-center">
            {errorMsg}
          </div>
        )}

        {successMsg && (
          <div className="mb-4 p-3 rounded-xl bg-emerald-500/20 border border-emerald-400 text-sm font-bold text-emerald-200 text-center animate-bounce">
            {successMsg}
          </div>
        )}

        {loading ? (
          <div className="py-12 text-center text-slate-400 text-sm">Loading Premium Catalog...</div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-h-[60vh] overflow-y-auto pr-1">
            {items.map(item => (
              <div
                key={item.id}
                className="rounded-2xl bg-slate-900 border border-slate-800 p-4 flex flex-col justify-between hover:border-amber-400/50 transition-all"
              >
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-display font-extrabold text-base text-amber-300">{item.name}</span>
                    {item.badge && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-500/25 border border-amber-400/40 text-[10px] font-bold text-amber-300 uppercase">
                        {item.badge}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-300 mb-4">{item.description}</p>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-slate-800">
                  <span className="font-num font-extrabold text-lg text-emerald-300">${item.priceUsd.toFixed(2)} USD</span>
                  <button
                    disabled={purchasingId === item.id}
                    onClick={() => handlePurchase(item)}
                    className="px-4 py-2 rounded-xl bg-[#0070ba] hover:bg-[#003087] text-white font-display text-xs font-extrabold shadow cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                  >
                    {purchasingId === item.id ? (
                      'Processing...'
                    ) : (
                      <>
                        <span>🅿️</span> PayPal Buy
                      </>
                    )}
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
