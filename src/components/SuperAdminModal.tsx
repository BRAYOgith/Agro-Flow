'use client';

import React, { useState, useEffect } from 'react';
import { api } from '../services/api';

interface SuperAdminModalProps {
  isOpen: boolean;
  onClose: () => void;
  onRefreshParent?: () => void;
}

export const SuperAdminModal: React.FC<SuperAdminModalProps> = ({ isOpen, onClose, onRefreshParent }) => {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<'stores' | 'claims' | 'payments'>('stores');
  const [message, setMessage] = useState<{ text: string; isError: boolean } | null>(null);

  // Manual credit form state
  const [creditStoreId, setCreditStoreId] = useState<string>('');
  const [creditAmount, setCreditAmount] = useState<number>(2700);
  const [creditReceipt, setCreditReceipt] = useState<string>('');
  const [creditMethod, setCreditMethod] = useState<'manual_mpesa' | 'bank_transfer' | 'cash_admin'>('manual_mpesa');

  // Rate edit modal state
  const [editingStore, setEditingStore] = useState<any>(null);
  const [editRate, setEditRate] = useState<number>(100);
  const [editTier, setEditTier] = useState<string>('starter');
  const [bonusDays, setBonusDays] = useState<number>(0);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await api.getSuperAdminOverview();
      setData(res);
      if (res.stores?.length > 0 && !creditStoreId) {
        setCreditStoreId(res.stores[0].storeId);
      }
    } catch (err: any) {
      setMessage({ text: err.message || 'Failed to load owner console', isError: true });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      loadData();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleApproveClaim = async (claimId: string) => {
    setMessage(null);
    try {
      const res = await api.superAdminAction({ action: 'approve_claim', claimId });
      setMessage({ text: res.message, isError: false });
      await loadData();
      onRefreshParent?.();
    } catch (err: any) {
      setMessage({ text: err.message, isError: true });
    }
  };

  const handleRejectClaim = async (claimId: string) => {
    setMessage(null);
    try {
      const res = await api.superAdminAction({ action: 'reject_claim', claimId });
      setMessage({ text: res.message, isError: false });
      await loadData();
    } catch (err: any) {
      setMessage({ text: err.message, isError: true });
    }
  };

  const handleManualCredit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    try {
      const res = await api.superAdminAction({
        action: 'manual_credit',
        storeId: creditStoreId,
        amount: creditAmount,
        mpesaReceipt: creditReceipt,
        paymentMethod: creditMethod,
      });
      setMessage({ text: res.message, isError: false });
      setCreditReceipt('');
      await loadData();
      onRefreshParent?.();
    } catch (err: any) {
      setMessage({ text: err.message, isError: true });
    }
  };

  const handleSaveStoreEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStore) return;
    setMessage(null);
    try {
      const res = await api.superAdminAction({
        action: 'update_store',
        storeId: editingStore.storeId,
        dailyRate: editRate,
        planTier: editTier,
        grantBonusDays: bonusDays > 0 ? bonusDays : undefined,
      });
      setMessage({ text: res.message, isError: false });
      setEditingStore(null);
      setBonusDays(0);
      await loadData();
      onRefreshParent?.();
    } catch (err: any) {
      setMessage({ text: err.message, isError: true });
    }
  };

  const handleLockStore = async (storeId: string, storeName: string) => {
    if (!confirm(`Lock store '${storeName}' immediately? POS checkout & writes will be blocked until renewal.`)) {
      return;
    }
    try {
      const res = await api.superAdminAction({ action: 'update_store', storeId, lockStore: true });
      setMessage({ text: res.message, isError: false });
      await loadData();
      onRefreshParent?.();
    } catch (err: any) {
      setMessage({ text: err.message, isError: true });
    }
  };

  return (
    <div className="fixed inset-0 bg-black/65 z-50 flex items-center justify-center p-4 backdrop-blur-xs">
      <div className="bg-white rounded-2xl max-w-5xl w-full p-6 shadow-2xl space-y-5 border border-[#dae2fd] max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-gray-200 pb-3">
          <div className="flex items-center gap-2.5">
            <span className="material-symbols-outlined text-2xl text-white p-2 bg-[#003b1b] rounded-xl">
              admin_panel_settings
            </span>
            <div>
              <h3 className="font-playfair font-bold text-lg text-[#131b2e]">
                AgroFlow Platform Owner Console (Super Admin)
              </h3>
              <p className="text-xs text-gray-500">
                Multi-Tenant Revenue, Store Pricing Control &amp; M-Pesa Payment Verification
              </p>
            </div>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-700 p-1 text-base cursor-pointer">
            ✕
          </button>
        </div>

        {message && (
          <div
            className={`p-3 rounded-xl border text-xs font-semibold flex items-center justify-between ${
              message.isError
                ? 'bg-red-50 text-red-800 border-red-200'
                : 'bg-emerald-50 text-emerald-900 border-emerald-200'
            }`}
          >
            <span>{message.text}</span>
            <button onClick={() => setMessage(null)} className="text-gray-400 hover:text-gray-600">✕</button>
          </div>
        )}

        {/* KPI Cards */}
        {data?.kpis && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200">
              <div className="text-[10px] uppercase font-bold text-emerald-800">Estimated MRR</div>
              <div className="font-mono font-extrabold text-lg text-[#003b1b] mt-0.5">
                KES {data.kpis.estimatedMrr.toLocaleString()}
              </div>
              <div className="text-[10px] text-emerald-700">{data.kpis.activeStores} active stores</div>
            </div>
            <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200">
              <div className="text-[10px] uppercase font-bold text-blue-800">Total Collected</div>
              <div className="font-mono font-extrabold text-lg text-blue-950 mt-0.5">
                KES {data.kpis.totalCollectedRevenue.toLocaleString()}
              </div>
              <div className="text-[10px] text-blue-700">Verified SaaS receipts</div>
            </div>
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200">
              <div className="text-[10px] uppercase font-bold text-amber-800">Pending Claims</div>
              <div className="font-mono font-extrabold text-lg text-amber-950 mt-0.5">
                {data.kpis.pendingClaimsCount}
              </div>
              <div className="text-[10px] text-amber-700">Awaiting owner approval</div>
            </div>
            <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-200">
              <div className="text-[10px] uppercase font-bold text-gray-600">Total Tenants</div>
              <div className="font-mono font-extrabold text-lg text-[#131b2e] mt-0.5">
                {data.kpis.totalStores}
              </div>
              <div className="text-[10px] text-gray-500">
                {data.kpis.graceStores} grace • {data.kpis.lockedStores} locked
              </div>
            </div>
          </div>
        )}

        {/* Tabs */}
        <div className="flex border-b border-gray-200 gap-4 text-xs font-bold">
          <button
            onClick={() => setActiveTab('stores')}
            className={`pb-2.5 cursor-pointer ${
              activeTab === 'stores' ? 'border-b-2 border-[#003b1b] text-[#003b1b]' : 'text-gray-500'
            }`}
          >
            Tenant Stores ({data?.stores?.length || 0})
          </button>
          <button
            onClick={() => setActiveTab('claims')}
            className={`pb-2.5 cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'claims' ? 'border-b-2 border-[#003b1b] text-[#003b1b]' : 'text-gray-500'
            }`}
          >
            <span>Manual M-Pesa Claims</span>
            {(data?.kpis?.pendingClaimsCount || 0) > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-white text-[10px]">
                {data.kpis.pendingClaimsCount}
              </span>
            )}
          </button>
          <button
            onClick={() => setActiveTab('payments')}
            className={`pb-2.5 cursor-pointer ${
              activeTab === 'payments' ? 'border-b-2 border-[#003b1b] text-[#003b1b]' : 'text-gray-500'
            }`}
          >
            Direct Credit &amp; Revenue Ledger
          </button>
        </div>

        {loading && !data ? (
          <div className="py-10 text-center text-xs text-gray-500">Loading platform tenants...</div>
        ) : null}

        {/* Tab 1: Stores */}
        {activeTab === 'stores' && data?.stores && (
          <div className="space-y-4">
            <div className="overflow-x-auto border border-gray-200 rounded-xl">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-gray-50 border-b text-[10px] uppercase text-gray-500">
                    <th className="py-2.5 px-3">Store / County</th>
                    <th className="py-2.5 px-3">Tier &amp; Rate</th>
                    <th className="py-2.5 px-3">Usage</th>
                    <th className="py-2.5 px-3">License Status</th>
                    <th className="py-2.5 px-3 text-right">Owner Controls</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {data.stores.map((s: any) => (
                    <tr key={s.storeId} className="hover:bg-gray-50">
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-[#131b2e]">{s.storeName}</div>
                        <div className="text-[10px] text-gray-500 font-mono">
                          {s.storeId} • {s.county} • {s.ownerPhone}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="uppercase text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-900 border border-emerald-200">
                          {s.planTier}
                        </span>
                        <div className="font-mono font-bold text-[#003b1b] mt-1">
                          KES {s.dailyRate}/day
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-[11px] text-gray-600">
                        {s.staffCount} staff • {s.productCount} SKUs • {s.txCount} sales
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            s.subscriptionStatus === 'locked'
                              ? 'bg-red-100 text-red-800'
                              : s.subscriptionStatus === 'grace_period'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {s.subscriptionStatus} ({s.daysRemaining}d)
                        </span>
                        <div className="text-[10px] text-gray-500 mt-0.5">
                          Wallet: KES {s.walletBalance.toLocaleString()}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right space-x-1.5 whitespace-nowrap">
                        <button
                          onClick={() => {
                            setEditingStore(s);
                            setEditRate(s.dailyRate);
                            setEditTier(s.planTier);
                            setBonusDays(0);
                          }}
                          className="px-2.5 py-1 bg-[#eaedff] text-[#003b1b] hover:bg-[#dae2fd] rounded font-bold text-[11px] cursor-pointer"
                        >
                          Pricing / Extend
                        </button>
                        {s.subscriptionStatus !== 'locked' && (
                          <button
                            onClick={() => handleLockStore(s.storeId, s.storeName)}
                            className="px-2 py-1 bg-red-50 text-red-700 hover:bg-red-100 rounded font-bold text-[11px] cursor-pointer"
                          >
                            Lock
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {editingStore && (
              <form
                onSubmit={handleSaveStoreEdit}
                className="p-4 bg-[#f2f3ff] border border-[#dae2fd] rounded-xl space-y-3 text-xs"
              >
                <div className="font-bold text-[#131b2e]">
                  Configure Pricing &amp; Access for {editingStore.storeName} ({editingStore.storeId})
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-bold text-gray-700 mb-1">Daily Rate (KES)</label>
                    <input
                      type="number"
                      min={10}
                      step={10}
                      value={editRate}
                      onChange={(e) => setEditRate(Number(e.target.value))}
                      className="w-full px-3 py-2 bg-white border border-gray-300 rounded-lg font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-gray-700 mb-1">Plan Tier</label>
                    <select
                      value={editTier}
                      onChange={(e) => setEditTier(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-gray-300 rounded-lg font-semibold"
                    >
                      <option value="starter">Starter (Single Agrovet)</option>
                      <option value="growth">Growth (Multi-Branch Stockist)</option>
                      <option value="cooperative">Cooperative / Hub</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-gray-700 mb-1">Grant Bonus Days (Optional)</label>
                    <input
                      type="number"
                      min={0}
                      value={bonusDays}
                      onChange={(e) => setBonusDays(Number(e.target.value))}
                      className="w-full px-3 py-2 bg-white border border-gray-300 rounded-lg font-mono"
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingStore(null)}
                    className="px-3 py-1.5 bg-gray-200 rounded-lg font-semibold text-gray-700 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 bg-[#003b1b] text-[#b1f2be] rounded-lg font-bold cursor-pointer"
                  >
                    Save Store Terms
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        {/* Tab 2: Pending Manual Claims */}
        {activeTab === 'claims' && (
          <div className="space-y-3 text-xs">
            {!data?.pendingClaims || data.pendingClaims.length === 0 ? (
              <div className="p-8 text-center text-gray-500 bg-gray-50 rounded-xl border border-dashed border-gray-300">
                No pending manual M-Pesa claims. When a store submits an M-Pesa confirmation code for license renewal, it will appear here for 1-click verification.
              </div>
            ) : (
              data.pendingClaims.map((c: any) => (
                <div
                  key={c.id}
                  className="p-4 bg-amber-50/60 border border-amber-200 rounded-xl flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    <div className="font-bold text-[#131b2e]">
                      {c.store_name || c.store_id} —{' '}
                      <span className="font-mono text-[#003b1b]">KES {Number(c.amount).toLocaleString()}</span>
                    </div>
                    <div className="text-[11px] text-gray-600 font-mono mt-0.5">
                      M-Pesa Ref: <strong>{c.mpesa_receipt}</strong> • Phone: {c.phone} • Submitted by {c.submitted_by}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleApproveClaim(c.id)}
                      className="px-3.5 py-1.5 bg-[#11bf36] hover:bg-[#0ea82f] text-white font-bold rounded-lg cursor-pointer"
                    >
                      Verify &amp; Credit License
                    </button>
                    <button
                      onClick={() => handleRejectClaim(c.id)}
                      className="px-3 py-1.5 bg-red-50 hover:bg-red-100 text-red-700 font-bold rounded-lg cursor-pointer"
                    >
                      Reject
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* Tab 3: Manual Credit & Payment Ledger */}
        {activeTab === 'payments' && (
          <div className="space-y-4 text-xs">
            <form onSubmit={handleManualCredit} className="p-4 bg-gray-50 border border-gray-200 rounded-xl space-y-3">
              <div className="font-bold text-[#131b2e]">
                Record Direct Store Payment (M-Pesa / Bank / Cash Onboarding)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Store</label>
                  <select
                    value={creditStoreId}
                    onChange={(e) => setCreditStoreId(e.target.value)}
                    className="w-full px-2.5 py-2 bg-white border border-gray-300 rounded-lg"
                  >
                    {(data?.stores || []).map((s: any) => (
                      <option key={s.storeId} value={s.storeId}>
                        {s.storeName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Amount (KES)</label>
                  <input
                    type="number"
                    min={10}
                    required
                    value={creditAmount}
                    onChange={(e) => setCreditAmount(Number(e.target.value))}
                    className="w-full px-2.5 py-2 bg-white border border-gray-300 rounded-lg font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">M-Pesa / Bank Ref *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. SJL8K4M2P1"
                    value={creditReceipt}
                    onChange={(e) => setCreditReceipt(e.target.value)}
                    className="w-full px-2.5 py-2 bg-white border border-gray-300 rounded-lg font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Channel</label>
                  <select
                    value={creditMethod}
                    onChange={(e) => setCreditMethod(e.target.value as any)}
                    className="w-full px-2.5 py-2 bg-white border border-gray-300 rounded-lg"
                  >
                    <option value="manual_mpesa">Manual M-Pesa</option>
                    <option value="bank_transfer">Bank Transfer</option>
                    <option value="cash_admin">Cash / Setup Fee</option>
                  </select>
                </div>
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#003b1b] text-[#b1f2be] font-bold rounded-lg cursor-pointer"
                >
                  Credit License Immediately
                </button>
              </div>
            </form>

            <div className="border border-gray-200 rounded-xl overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-gray-50 border-b text-[10px] uppercase text-gray-500">
                    <th className="py-2 px-3">Date</th>
                    <th className="py-2 px-3">Store</th>
                    <th className="py-2 px-3">Receipt</th>
                    <th className="py-2 px-3">Amount</th>
                    <th className="py-2 px-3">Days Added</th>
                    <th className="py-2 px-3">Approved By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {(data?.recentPayments || []).length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-gray-400">
                        No SaaS payments recorded yet.
                      </td>
                    </tr>
                  ) : (
                    data.recentPayments.map((p: any) => (
                      <tr key={p.id}>
                        <td className="py-2 px-3 text-gray-500">{String(p.processed_at || '').slice(0, 16)}</td>
                        <td className="py-2 px-3 font-semibold">{p.store_name || p.store_id}</td>
                        <td className="py-2 px-3 font-mono font-bold">{p.mpesa_receipt}</td>
                        <td className="py-2 px-3 font-mono font-bold text-[#003b1b]">
                          KES {Number(p.amount).toLocaleString()}
                        </td>
                        <td className="py-2 px-3 font-bold text-emerald-700">+{p.days_added}d</td>
                        <td className="py-2 px-3 text-gray-500">{p.approved_by || p.payment_method}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
