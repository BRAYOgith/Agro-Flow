import React, { useState } from 'react';
import { api } from '../services/api';

interface LoginModalProps {
  isOpen: boolean;
  onLoginSuccess: (user: any) => void;
}

export const LoginModal: React.FC<LoginModalProps> = ({ isOpen, onLoginSuccess }) => {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [storeName, setStoreName] = useState('');
  const [county, setCounty] = useState('Kirinyaga');
  const [ownerName, setOwnerName] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [managerPin, setManagerPin] = useState('');
  const [loadStarterCatalog, setLoadStarterCatalog] = useState(true);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const data = await api.login(username, password);
      onLoginSuccess(data.user);
    } catch (err: any) {
      setError(err.message || 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const data = await api.signupStore({
        storeName,
        county,
        ownerName,
        ownerPhone,
        username,
        password,
        managerPin,
        loadStarterCatalog,
      });
      onLoginSuccess(data.user);
    } catch (err: any) {
      setError(err.message || 'Store registration failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/70 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4 animate-in fade-in zoom-in-95 duration-200 max-h-[92vh] overflow-y-auto">
        <div className="text-center space-y-1">
          <div className="w-12 h-12 bg-[#003b1b] text-white rounded-xl mx-auto flex items-center justify-center font-bold text-xl shadow-md">
            🌾
          </div>
          <h2 className="font-extrabold text-xl text-[#131b2e] tracking-tight">
            {mode === 'login' ? 'AgroFlow Sign In' : 'Register Your Agrovet'}
          </h2>
          <p className="text-xs text-gray-500">
            {mode === 'login'
              ? 'Sign in with your store staff or Platform Owner credentials'
              : 'Launch your isolated store workspace with a 14-day free trial'}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-1.5 bg-gray-100 p-1 rounded-xl text-xs font-bold">
          <button
            type="button"
            onClick={() => { setMode('login'); setError(null); }}
            className={`py-1.5 rounded-lg cursor-pointer ${
              mode === 'login' ? 'bg-white text-[#003b1b] shadow-xs' : 'text-gray-500'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => { setMode('signup'); setError(null); }}
            className={`py-1.5 rounded-lg cursor-pointer ${
              mode === 'signup' ? 'bg-white text-[#003b1b] shadow-xs' : 'text-gray-500'
            }`}
          >
            New Store (14d Trial)
          </button>
        </div>

        {error && (
          <div className="p-3 bg-red-50 text-red-800 text-xs rounded-lg border border-red-200 font-semibold text-center">
            {error}
          </div>
        )}

        {mode === 'login' ? (
          <form onSubmit={handleLogin} className="space-y-4 text-xs">
            <div>
              <label className="font-bold text-gray-700 block mb-1">Username / Personnel ID:</label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                placeholder="e.g. john.mwangi"
                className="w-full px-3.5 py-2.5 text-xs bg-gray-50 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#006a61] focus:bg-white"
              />
            </div>

            <div>
              <label className="font-bold text-gray-700 block mb-1">Password:</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                placeholder="Enter password"
                className="w-full px-3.5 py-2.5 text-xs bg-gray-50 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#006a61] focus:bg-white"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 bg-[#003b1b] text-[#b1f2be] hover:bg-[#14532d] font-bold text-xs rounded-xl shadow-md transition-all cursor-pointer disabled:opacity-50"
            >
              {loading ? 'Authenticating...' : 'Sign In'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleSignup} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="font-bold text-gray-700 block mb-1">Agrovet / Store Name *</label>
                <input
                  type="text"
                  required
                  value={storeName}
                  onChange={(e) => setStoreName(e.target.value)}
                  placeholder="e.g. Karatina Agro Hub"
                  className="w-full px-3 py-2 bg-gray-50 border border-gray-300 rounded-lg"
                />
              </div>
              <div>
                <label className="font-bold text-gray-700 block mb-1">County *</label>
                <input
                  type="text"
                  required
                  value={county}
                  onChange={(e) => setCounty(e.target.value)}
                  placeholder="e.g. Nyeri"
                  className="w-full px-3 py-2 bg-gray-50 border border-gray-300 rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="font-bold text-gray-700 block mb-1">Owner Full Name *</label>
                <input
                  type="text"
                  required
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  placeholder="e.g. Grace Wambui"
                  className="w-full px-3 py-2 bg-gray-50 border border-gray-300 rounded-lg"
                />
              </div>
              <div>
                <label className="font-bold text-gray-700 block mb-1">M-Pesa Phone *</label>
                <input
                  type="tel"
                  required
                  value={ownerPhone}
                  onChange={(e) => setOwnerPhone(e.target.value)}
                  placeholder="0712345678"
                  className="w-full px-3 py-2 bg-gray-50 border border-gray-300 rounded-lg font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="font-bold text-gray-700 block mb-1">Login Username *</label>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="e.g. grace.wambui"
                  className="w-full px-3 py-2 bg-gray-50 border border-gray-300 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="font-bold text-gray-700 block mb-1">4-Digit Manager PIN *</label>
                <input
                  type="password"
                  required
                  maxLength={4}
                  value={managerPin}
                  onChange={(e) => setManagerPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="4 digits"
                  className="w-full px-3 py-2 bg-gray-50 border border-gray-300 rounded-lg font-mono"
                />
              </div>
            </div>

            <div>
              <label className="font-bold text-gray-700 block mb-1">Account Password (min 6 chars) *</label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Create a strong password"
                className="w-full px-3 py-2 bg-gray-50 border border-gray-300 rounded-lg"
              />
            </div>

            <label className="flex items-center gap-2 text-[11px] text-gray-700 bg-emerald-50 p-2.5 rounded-lg border border-emerald-200 cursor-pointer">
              <input
                type="checkbox"
                checked={loadStarterCatalog}
                onChange={(e) => setLoadStarterCatalog(e.target.checked)}
              />
              <span>Pre-load starter Kenyan Agrovet SKU catalog (Ridomil, DAP, CAN, H614D, Vet)</span>
            </label>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 bg-[#11bf36] hover:bg-[#0ea82f] text-white font-bold text-xs rounded-xl shadow-md transition-all cursor-pointer disabled:opacity-50"
            >
              {loading ? 'Provisioning Store...' : 'Create Store & Start 14-Day Free Trial'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
