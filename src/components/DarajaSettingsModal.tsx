'use client';

import React, { useState, useEffect } from 'react';
import { api } from '../services/api';

interface DarajaSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSettingsSaved?: () => void;
}

export const DarajaSettingsModal: React.FC<DarajaSettingsModalProps> = ({
  isOpen,
  onClose,
  onSettingsSaved,
}) => {
  const [activeTab, setActiveTab] = useState<'daraja' | 'sms'>('daraja');

  // Daraja state
  const [darajaType, setDarajaType] = useState<'BuyGoods' | 'Paybill'>('BuyGoods');
  const [storeNumber, setStoreNumber] = useState<string>('');
  const [shortcode, setShortcode] = useState<string>('');
  const [consumerKey, setConsumerKey] = useState<string>('');
  const [consumerSecret, setConsumerSecret] = useState<string>('');
  const [passkey, setPasskey] = useState<string>('');
  const [darajaPin, setDarajaPin] = useState<string>('');
  const [darajaMeta, setDarajaMeta] = useState<any>(null);

  // SMS state
  const [smsUsername, setSmsUsername] = useState<string>('');
  const [smsApiKey, setSmsApiKey] = useState<string>('');
  const [smsSenderId, setSmsSenderId] = useState<string>('');
  const [smsPin, setSmsPin] = useState<string>('');
  const [smsMeta, setSmsMeta] = useState<any>(null);

  const [isTesting, setIsTesting] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<{ text: string; isError: boolean } | null>(null);

  useEffect(() => {
    if (isOpen) {
      loadAllSettings();
    }
  }, [isOpen]);

  const loadAllSettings = async () => {
    try {
      const [d, s] = await Promise.all([
        api.getDarajaSettings().catch(() => null),
        api.getSmsSettings().catch(() => null),
      ]);
      if (d) {
        setDarajaType(d.darajaType || 'BuyGoods');
        setStoreNumber(d.storeNumber || '');
        setShortcode(d.shortcode || '');
        setDarajaMeta(d);
      }
      if (s) {
        setSmsUsername(s.username || '');
        setSmsSenderId(s.senderId || '');
        setSmsMeta(s);
      }
    } catch (err) {
      console.error('Failed to load integration settings', err);
    }
  };

  if (!isOpen) return null;

  const handleTestDaraja = async () => {
    setIsTesting(true);
    setStatusMessage(null);
    try {
      const res = await api.testDarajaSettings(shortcode);
      setStatusMessage({ text: res.message, isError: false });
    } catch (err: any) {
      setStatusMessage({ text: err.message || 'Test handshake failed', isError: true });
    } finally {
      setIsTesting(false);
    }
  };

  const handleSaveDaraja = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!darajaPin.trim()) {
      setStatusMessage({ text: 'Manager PIN is required to save credentials.', isError: true });
      return;
    }
    setIsSaving(true);
    setStatusMessage(null);
    try {
      const res = await api.saveDarajaSettings({
        shortcode,
        storeNumber,
        darajaType,
        consumerKey: consumerKey || undefined,
        consumerSecret: consumerSecret || undefined,
        passkey: passkey || undefined,
        pin: darajaPin,
      });
      setStatusMessage({ text: res.message, isError: false });
      setConsumerKey('');
      setConsumerSecret('');
      setPasskey('');
      setDarajaPin('');
      await loadAllSettings();
      onSettingsSaved?.();
    } catch (err: any) {
      setStatusMessage({ text: err.message || 'Failed to save Daraja credentials', isError: true });
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveSms = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!smsPin.trim()) {
      setStatusMessage({ text: 'Manager PIN is required to save SMS API credentials.', isError: true });
      return;
    }
    setIsSaving(true);
    setStatusMessage(null);
    try {
      const res = await api.saveSmsSettings({
        username: smsUsername,
        apiKey: smsApiKey || undefined,
        senderId: smsSenderId,
        pin: smsPin,
      });
      setStatusMessage({ text: res.message, isError: false });
      setSmsApiKey('');
      setSmsPin('');
      await loadAllSettings();
      onSettingsSaved?.();
    } catch (err: any) {
      setStatusMessage({ text: err.message || 'Failed to save SMS settings', isError: true });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-xs">
      <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl space-y-4 border border-[#dae2fd] max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-gray-200 pb-3">
          <div className="flex items-center gap-2.5">
            <span className="material-symbols-outlined text-2xl text-[#003b1b] p-2 bg-[#f2f3ff] rounded-xl">
              hub
            </span>
            <div>
              <h3 className="font-playfair font-bold text-lg text-[#131b2e]">
                Payments &amp; SMS Gateway Integrations
              </h3>
              <p className="text-xs text-gray-500">
                Plug-and-play API slots — add Daraja &amp; Africa&apos;s Talking keys whenever you&apos;re ready
              </p>
            </div>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 p-1 text-base cursor-pointer">
            ✕
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-gray-200 gap-4 text-xs font-bold">
          <button
            onClick={() => { setActiveTab('daraja'); setStatusMessage(null); }}
            className={`pb-2.5 cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'daraja' ? 'border-b-2 border-[#003b1b] text-[#003b1b]' : 'text-gray-500'
            }`}
          >
            <span>Safaricom M-Pesa (Daraja 2.0)</span>
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] ${
                darajaMeta?.isConfigured ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
              }`}
            >
              {darajaMeta?.isConfigured ? 'Live STK' : 'Manual Mode'}
            </span>
          </button>
          <button
            onClick={() => { setActiveTab('sms'); setStatusMessage(null); }}
            className={`pb-2.5 cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'sms' ? 'border-b-2 border-[#003b1b] text-[#003b1b]' : 'text-gray-500'
            }`}
          >
            <span>Africa&apos;s Talking SMS &amp; Outbox</span>
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] ${
                smsMeta?.isConfigured ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
              }`}
            >
              {smsMeta?.isConfigured ? 'Live SMS' : 'WhatsApp Fallback'}
            </span>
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

        {activeTab === 'daraja' && (
          <form onSubmit={handleSaveDaraja} className="space-y-3.5 text-xs">
            <div className="bg-emerald-50/70 p-3 rounded-xl border border-emerald-200 text-emerald-950">
              <strong>Don&apos;t have Daraja keys yet?</strong> Just enter your store&apos;s Till or Paybill number below and leave the API keys blank. Your POS will run smoothly in <strong>Manual M-Pesa Confirmation Code</strong> mode, and automated STK Push will activate the moment you paste your Daraja keys here (or in <code>.env</code>).
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setDarajaType('BuyGoods')}
                className={`p-2.5 rounded-xl border font-bold text-left cursor-pointer ${
                  darajaType === 'BuyGoods'
                    ? 'border-[#003b1b] bg-emerald-50 text-[#003b1b]'
                    : 'border-gray-200 bg-white text-gray-600'
                }`}
              >
                BuyGoods (Till Number)
                <span className="block text-[10px] font-normal text-gray-500">CustomerBuyGoodsOnline</span>
              </button>
              <button
                type="button"
                onClick={() => setDarajaType('Paybill')}
                className={`p-2.5 rounded-xl border font-bold text-left cursor-pointer ${
                  darajaType === 'Paybill'
                    ? 'border-[#003b1b] bg-emerald-50 text-[#003b1b]'
                    : 'border-gray-200 bg-white text-gray-600'
                }`}
              >
                Paybill Shortcode
                <span className="block text-[10px] font-normal text-gray-500">CustomerPayBillOnline</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-gray-700 mb-1">
                  {darajaType === 'BuyGoods' ? 'Till Number (PartyB) *' : 'Paybill Shortcode *'}
                </label>
                <input
                  type="text"
                  required
                  value={shortcode}
                  onChange={(e) => setShortcode(e.target.value)}
                  placeholder="e.g. 592019"
                  className="w-full px-3 py-2 bg-gray-50 border border-gray-300 rounded-lg font-mono font-bold"
                />
              </div>

              {darajaType === 'BuyGoods' && (
                <div>
                  <label className="block font-bold text-gray-700 mb-1">
                    Head Office / Store Number (Optional)
                  </label>
                  <input
                    type="text"
                    value={storeNumber}
                    onChange={(e) => setStoreNumber(e.target.value)}
                    placeholder="BusinessShortCode for BuyGoods"
                    className="w-full px-3 py-2 bg-gray-50 border border-gray-300 rounded-lg font-mono"
                  />
                </div>
              )}
            </div>

            <div className="p-3.5 bg-gray-50 border border-gray-200 rounded-xl space-y-2.5">
              <div className="font-bold text-gray-800">
                Daraja 2.0 API Credentials (AES-256-GCM Encrypted — Optional until ready)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-gray-600 mb-1">
                    Consumer Key {darajaMeta?.hasConsumerKey && `(${darajaMeta.consumerKeyMasked})`}
                  </label>
                  <input
                    type="password"
                    value={consumerKey}
                    onChange={(e) => setConsumerKey(e.target.value)}
                    placeholder="Paste Daraja Consumer Key..."
                    className="w-full px-3 py-1.5 bg-white border border-gray-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-gray-600 mb-1">
                    Consumer Secret {darajaMeta?.hasConsumerSecret && `(${darajaMeta.consumerSecretMasked})`}
                  </label>
                  <input
                    type="password"
                    value={consumerSecret}
                    onChange={(e) => setConsumerSecret(e.target.value)}
                    placeholder="Paste Daraja Consumer Secret..."
                    className="w-full px-3 py-1.5 bg-white border border-gray-300 rounded-lg font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block text-gray-600 mb-1">
                  Lipa Na M-Pesa Online Passkey {darajaMeta?.hasPasskey && `(${darajaMeta.passkeyMasked})`}
                </label>
                <input
                  type="password"
                  value={passkey}
                  onChange={(e) => setPasskey(e.target.value)}
                  placeholder="Paste Daraja Passkey..."
                  className="w-full px-3 py-1.5 bg-white border border-gray-300 rounded-lg font-mono"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-end justify-between gap-3 pt-2 border-t border-gray-200">
              <div className="w-48">
                <label className="block font-bold text-gray-700 mb-1">Manager PIN *</label>
                <input
                  type="password"
                  maxLength={4}
                  required
                  value={darajaPin}
                  onChange={(e) => setDarajaPin(e.target.value)}
                  placeholder="4-digit PIN"
                  className="w-full px-3 py-2 bg-gray-50 border border-gray-300 rounded-lg font-mono"
                />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isTesting}
                  onClick={handleTestDaraja}
                  className="px-3.5 py-2 bg-[#eaedff] hover:bg-[#dae2fd] text-[#003b1b] font-bold rounded-lg cursor-pointer"
                >
                  {isTesting ? 'Testing...' : 'Test Config'}
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-4 py-2 bg-[#003b1b] hover:bg-[#14532d] text-[#b1f2be] font-bold rounded-lg cursor-pointer"
                >
                  {isSaving ? 'Encrypting...' : 'Save M-Pesa Settings'}
                </button>
              </div>
            </div>
          </form>
        )}

        {activeTab === 'sms' && (
          <div className="space-y-4 text-xs">
            <form onSubmit={handleSaveSms} className="space-y-3">
              <div className="bg-blue-50/70 p-3 rounded-xl border border-blue-200 text-blue-950">
                <strong>Don&apos;t have Africa&apos;s Talking keys yet?</strong> Every receipt and farmer debt reminder is automatically saved in the <strong>SMS Outbox</strong> below with a <strong>1-click WhatsApp send link</strong> at KES 0 cost. Add your Africa&apos;s Talking keys anytime to switch to automatic SMS!
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">AT Username</label>
                  <input
                    type="text"
                    value={smsUsername}
                    onChange={(e) => setSmsUsername(e.target.value)}
                    placeholder="e.g. sandbox or app_name"
                    className="w-full px-3 py-2 bg-gray-50 border border-gray-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">
                    API Key {smsMeta?.hasApiKey && `(${smsMeta.apiKeyMasked})`}
                  </label>
                  <input
                    type="password"
                    value={smsApiKey}
                    onChange={(e) => setSmsApiKey(e.target.value)}
                    placeholder="Paste AT API Key..."
                    className="w-full px-3 py-2 bg-gray-50 border border-gray-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Sender ID (Optional)</label>
                  <input
                    type="text"
                    value={smsSenderId}
                    onChange={(e) => setSmsSenderId(e.target.value)}
                    placeholder="e.g. MYAGROVET"
                    className="w-full px-3 py-2 bg-gray-50 border border-gray-300 rounded-lg font-mono uppercase"
                  />
                </div>
              </div>

              <div className="flex items-end justify-between gap-3 pt-2 border-t border-gray-200">
                <div className="w-48">
                  <label className="block font-bold text-gray-700 mb-1">Manager PIN *</label>
                  <input
                    type="password"
                    maxLength={4}
                    required
                    value={smsPin}
                    onChange={(e) => setSmsPin(e.target.value)}
                    placeholder="4-digit PIN"
                    className="w-full px-3 py-2 bg-gray-50 border border-gray-300 rounded-lg font-mono"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-4 py-2 bg-[#003b1b] hover:bg-[#14532d] text-[#b1f2be] font-bold rounded-lg cursor-pointer"
                >
                  {isSaving ? 'Saving...' : 'Save SMS API Keys'}
                </button>
              </div>
            </form>

            {/* Outbox Log */}
            <div className="space-y-2 pt-2 border-t border-gray-200">
              <div className="font-bold text-[#131b2e]">Recent SMS Outbox &amp; WhatsApp Fallback Queue</div>
              <div className="max-h-48 overflow-y-auto border border-gray-200 rounded-xl divide-y divide-gray-100">
                {!smsMeta?.outbox || smsMeta.outbox.length === 0 ? (
                  <div className="p-4 text-center text-gray-400">
                    No receipts or debt reminders queued yet.
                  </div>
                ) : (
                  smsMeta.outbox.map((m: any) => (
                    <div key={m.id} className="p-2.5 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-mono font-bold text-[#131b2e] flex items-center gap-2">
                          <span>{m.recipient_phone}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] uppercase font-sans ${
                              m.status === 'sent'
                                ? 'bg-emerald-100 text-emerald-800'
                                : m.status === 'queued_no_keys'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-red-100 text-red-800'
                            }`}
                          >
                            {m.status}
                          </span>
                        </div>
                        <p className="text-[11px] text-gray-600 mt-0.5 line-clamp-2">{m.message}</p>
                      </div>
                      <a
                        href={m.whatsappUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1 bg-[#11bf36] hover:bg-[#0ea82f] text-white font-bold rounded-lg shrink-0 text-[10px]"
                      >
                        Send WhatsApp
                      </a>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
