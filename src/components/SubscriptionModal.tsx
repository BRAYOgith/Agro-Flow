'use client';

import React, { useState } from 'react';
import { api } from '../services/api';

interface SubscriptionModalProps {
  isOpen: boolean;
  onClose: () => void;
  subscription: any | null;
  userRole?: string;
  onRefresh: () => void;
}

export const SubscriptionModal: React.FC<SubscriptionModalProps> = ({
  isOpen,
  onClose,
  subscription,
  userRole,
  onRefresh,
}) => {
  const [selectedDays, setSelectedDays] = useState<number>(30);
  const [phoneNumber, setPhoneNumber] = useState<string>(subscription?.ownerPhone || '');
  const [mpesaReceipt, setMpesaReceipt] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<{ text: string; isError: boolean } | null>(null);

  // Strictly visible ONLY to Platform Owner (super_admin)
  const isSuperAdmin = userRole === 'super_admin';
  const [showRateSettings, setShowRateSettings] = useState<boolean>(false);
  const [newRate, setNewRate] = useState<number>(subscription?.dailyRate || 100);
  const [ownerPin, setOwnerPin] = useState<string>('');

  if (!isOpen) return null;

  const dailyRate = subscription?.dailyRate || 100;
  const platformDarajaReady = Boolean(subscription?.platformDarajaConfigured);
  const packages = subscription?.packages || {
    oneDay: { days: 1, amount: dailyRate, label: `1 Day (KES ${dailyRate})` },
    oneWeek: { days: 7, amount: dailyRate * 7, label: `1 Week (KES ${dailyRate * 7})` },
    oneMonth: { days: 30, amount: Math.round(dailyRate * 30 * 0.9), label: `1 Month (KES ${Math.round(dailyRate * 30 * 0.9)})` },
  };

  const getActiveAmount = (): number => {
    if (selectedDays === 1) return packages.oneDay.amount;
    if (selectedDays === 7) return packages.oneWeek.amount;
    return packages.oneMonth.amount;
  };

  const handleStkTopup = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = getActiveAmount();
    setIsSubmitting(true);
    setStatusMessage(null);
    try {
      const res = await api.topupSubscription({
        amount,
        phone: phoneNumber || subscription?.ownerPhone || '',
        mode: 'stk_push',
      });
      setStatusMessage({ text: res.message, isError: false });
      onRefresh();
    } catch (err: any) {
      setStatusMessage({ text: err.message || 'Failed to initiate M-Pesa STK push', isError: true });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleManualClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = getActiveAmount();
    if (!mpesaReceipt.trim()) {
      setStatusMessage({ text: 'Enter the M-Pesa confirmation code from your Safaricom SMS.', isError: true });
      return;
    }
    setIsSubmitting(true);
    setStatusMessage(null);
    try {
      const res = await api.topupSubscription({
        amount,
        phone: phoneNumber || subscription?.ownerPhone || '',
        mode: 'manual_claim',
        mpesaReceipt: mpesaReceipt.trim().toUpperCase(),
      });
      setStatusMessage({ text: res.message, isError: false });
      setMpesaReceipt('');
      onRefresh();
    } catch (err: any) {
      setStatusMessage({ text: err.message || 'Failed to submit payment claim', isError: true });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUpdateRate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ownerPin.trim()) {
      setStatusMessage({ text: 'Platform Owner PIN is required.', isError: true });
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await api.updateSubscriptionSettings({
        storeId: subscription?.storeId,
        dailyRate: newRate,
        pin: ownerPin,
      });
      setStatusMessage({ text: res.message, isError: false });
      setShowRateSettings(false);
      setOwnerPin('');
      onRefresh();
    } catch (err: any) {
      setStatusMessage({ text: err.message || 'Failed to update daily rate', isError: true });
    } finally {
      setIsSubmitting(false);
    }
  };

  const isLocked = subscription?.subscriptionStatus === 'locked';
  const isGrace = subscription?.subscriptionStatus === 'grace_period';

  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-xs">
      <div className="bg-white rounded-2xl max-w-xl w-full p-6 shadow-2xl space-y-4 border border-[#dae2fd] max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-gray-200 pb-3">
          <div className="flex items-center gap-2.5">
            <span className="material-symbols-outlined text-2xl text-[#003b1b] p-2 bg-[#f2f3ff] rounded-xl">
              verified
            </span>
            <div>
              <h3 className="font-playfair font-bold text-lg text-[#131b2e]">AgroFlow SaaS License</h3>
              <p className="text-xs text-gray-500">Store Operating License &amp; Pay-As-You-Go Renewal</p>
            </div>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 p-1 text-base cursor-pointer">
            ✕
          </button>
        </div>

        {statusMessage && (
          <div
            className={`p-3 rounded-xl border text-xs font-semibold flex items-center justify-between ${
              statusMessage.isError
                ? 'bg-red-50 text-red-800 border-red-200'
                : 'bg-emerald-50 text-emerald-900 border-emerald-200'
            }`}
          >
            <span>{statusMessage.text}</span>
            <button onClick={() => setStatusMessage(null)} className="text-gray-400 hover:text-gray-600">✕</button>
          </div>
        )}

        {/* Current Health Banner */}
        <div
          className={`p-4 rounded-xl border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 ${
            isLocked
              ? 'bg-red-50/80 border-red-200 text-red-950'
              : isGrace
              ? 'bg-amber-50/80 border-amber-200 text-amber-950'
              : 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
          }`}
        >
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="font-bold text-sm">
                {isLocked ? 'License Locked (Overdue)' : isGrace ? 'Grace Period Active (24h left)' : 'Active Store License'}
              </span>
              <span className="text-[10px] uppercase font-mono font-bold px-2 py-0.5 rounded bg-white/80 border border-current">
                {subscription?.daysRemaining > 0 ? `${subscription.daysRemaining}d remaining` : 'Expired'}
              </span>
            </div>
            <p className="text-xs opacity-90">
              Store: <strong>{subscription?.storeName}</strong> • Rate: <strong>KES {dailyRate.toLocaleString()}/day</strong> • Wallet: <strong>KES {(subscription?.walletBalance || 0).toLocaleString()}</strong>
            </p>
          </div>

          {isSuperAdmin && (
            <button
              type="button"
              onClick={() => setShowRateSettings(!showRateSettings)}
              className="text-[11px] font-bold text-[#003b1b] bg-white px-2.5 py-1 rounded-lg border border-gray-200 hover:bg-gray-50 cursor-pointer shrink-0"
            >
              {showRateSettings ? 'Close Owner Config' : 'Owner Rate Config'}
            </button>
          )}
        </div>

        {/* Super Admin ONLY Rate Adjustment Panel */}
        {isSuperAdmin && showRateSettings && (
          <form onSubmit={handleUpdateRate} className="bg-gray-50 p-4 rounded-xl border border-gray-200 text-xs space-y-3">
            <div className="font-bold text-gray-800">Platform Owner: Adjust Daily Rate</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-gray-700 mb-1">New Daily Rate (KES)</label>
                <input
                  type="number"
                  min="10"
                  step="10"
                  required
                  value={newRate}
                  onChange={(e) => setNewRate(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-white border border-gray-200 rounded-lg font-bold font-mono"
                />
              </div>
              <div>
                <label className="block font-bold text-gray-700 mb-1">Platform Owner PIN</label>
                <input
                  type="password"
                  maxLength={4}
                  required
                  value={ownerPin}
                  onChange={(e) => setOwnerPin(e.target.value)}
                  placeholder="4-digit PIN"
                  className="w-full px-3 py-2 bg-white border border-gray-200 rounded-lg font-mono"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowRateSettings(false)}
                className="px-3 py-1.5 bg-gray-200 rounded font-semibold text-gray-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-4 py-1.5 bg-[#003b1b] text-[#b1f2be] font-bold rounded"
              >
                Save Rate
              </button>
            </div>
          </form>
        )}

        {/* Renewal Packages */}
        <div className="space-y-3 text-xs">
          <label className="block font-bold text-gray-800">1. Select Renewal Package:</label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[
              { days: 1, title: '1 Day Pass', amount: packages.oneDay.amount, sub: '24 Hours Access' },
              { days: 7, title: '1 Week Pass', amount: packages.oneWeek.amount, sub: '7 Days Continuous' },
              { days: 30, title: '1 Month Pass', amount: packages.oneMonth.amount, sub: '30 Days (10% Off)' },
            ].map((pkg) => (
              <div
                key={pkg.days}
                onClick={() => setSelectedDays(pkg.days)}
                className={`p-3.5 rounded-xl border text-center cursor-pointer transition-all ${
                  selectedDays === pkg.days
                    ? 'border-[#003b1b] bg-emerald-50/70 ring-2 ring-[#003b1b]/20'
                    : 'border-gray-200 bg-white hover:border-gray-300'
                }`}
              >
                <span className="text-[10px] text-gray-500 font-bold uppercase block">{pkg.title}</span>
                <span className="font-mono font-bold text-base text-[#003b1b] block my-0.5">
                  KES {pkg.amount.toLocaleString()}
                </span>
                <span className="text-[10px] text-emerald-800 font-semibold">{pkg.sub}</span>
              </div>
            ))}
          </div>

          {/* M-Pesa Phone */}
          <div>
            <label className="block font-bold text-gray-700 mb-1">2. Your M-Pesa Phone Number *</label>
            <input
              type="tel"
              required
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(e.target.value)}
              placeholder="0712345678 or 254712345678"
              className="w-full px-3 py-2 bg-gray-50 border border-gray-300 rounded-lg font-mono font-semibold"
            />
          </div>

          {/* Payment Path A: Automated STK Push (live once Daraja keys added) */}
          {platformDarajaReady ? (
            <form onSubmit={handleStkTopup} className="pt-1">
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-2.5 bg-[#003b1b] hover:bg-[#14532d] text-[#b1f2be] font-bold rounded-xl cursor-pointer disabled:opacity-50"
              >
                {isSubmitting
                  ? 'Sending M-Pesa Prompt...'
                  : `Instant STK Push: Pay KES ${getActiveAmount().toLocaleString()}`}
              </button>
            </form>
          ) : (
            <div className="p-3.5 bg-amber-50/80 border border-amber-200 rounded-xl space-y-2.5">
              <div className="font-bold text-amber-950">
                3. Pay via M-Pesa Paybill &amp; Submit Confirmation Code
              </div>
              <div className="text-[11px] text-amber-900 bg-white/80 p-2.5 rounded-lg border border-amber-200 font-mono">
                Paybill / Till: <strong>{subscription?.manualPaybill || '522522'}</strong> • Account:{' '}
                <strong>{subscription?.manualAccountReference || subscription?.storeId?.toUpperCase()}</strong> • Amount:{' '}
                <strong>KES {getActiveAmount().toLocaleString()}</strong>
              </div>
              <form onSubmit={handleManualClaim} className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  required
                  value={mpesaReceipt}
                  onChange={(e) => setMpesaReceipt(e.target.value.toUpperCase())}
                  placeholder="Enter M-Pesa Ref (e.g. SJL8K4M2P1)"
                  className="flex-1 px-3 py-2 bg-white border border-amber-300 rounded-lg font-mono font-bold uppercase"
                />
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2 bg-[#003b1b] hover:bg-[#14532d] text-[#b1f2be] font-bold rounded-lg cursor-pointer shrink-0"
                >
                  {isSubmitting ? 'Submitting...' : 'Submit M-Pesa Code'}
                </button>
              </form>
            </div>
          )}

          {/* Pending Claims */}
          {subscription?.pendingClaims?.length > 0 && (
            <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl text-[11px] space-y-1">
              <div className="font-bold text-blue-900">Pending Payment Verification:</div>
              {subscription.pendingClaims.map((c: any) => (
                <div key={c.id} className="flex justify-between font-mono text-blue-800">
                  <span>{c.mpesa_receipt}</span>
                  <span>KES {Number(c.amount).toLocaleString()} (Pending Admin)</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
