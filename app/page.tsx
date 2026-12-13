'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  ScreenType,
  ProductItem,
  CartItem,
  FarmerRecord,
  ShiftTransaction,
  DenominationTally,
  ShiftSummary,
  InwardLineItem,
  AuthUserProfile,
  CompletedReceipt,
} from '@/src/types';
import { api } from '@/src/services/api';
import { Sidebar } from '@/src/components/Sidebar';
import { Header } from '@/src/components/Header';
import { OverviewScreen } from '@/src/components/screens/OverviewScreen';
import { PosScreen } from '@/src/components/screens/PosScreen';
import { InventoryScreen } from '@/src/components/screens/InventoryScreen';
import { FarmersScreen } from '@/src/components/screens/FarmersScreen';
import { CreditLedgerScreen } from '@/src/components/screens/CreditLedgerScreen';
import { ShiftCloseScreen } from '@/src/components/screens/ShiftCloseScreen';
import { SuppliersScreen } from '@/src/components/screens/SuppliersScreen';
import { PlatformUpdateModal } from '@/src/components/PlatformUpdateModal';
import { LoginModal } from '@/src/components/LoginModal';
import { LandingLoginPage } from '@/src/components/LandingLoginPage';
import { SubscriptionModal } from '@/src/components/SubscriptionModal';
import { DarajaSettingsModal } from '@/src/components/DarajaSettingsModal';
import { SuperAdminModal } from '@/src/components/SuperAdminModal';

export default function Home() {
  const [currentScreen, setCurrentScreen] = useState<ScreenType>('dashboard');
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [farmers, setFarmers] = useState<FarmerRecord[]>([]);
  const [transactions, setTransactions] = useState<ShiftTransaction[]>([]);
  const [denominations, setDenominations] = useState<DenominationTally[]>([]);
  const [shiftSummary, setShiftSummary] = useState<ShiftSummary | null>(null);
  const [inwardLines, setInwardLines] = useState<InwardLineItem[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [lastReceipt, setLastReceipt] = useState<CompletedReceipt | null>(null);
  const [toastMessage, setToastMessage] = useState<{
    title: string;
    desc: string;
    type?: 'success' | 'info';
    actionUrl?: string;
    actionLabel?: string;
  } | null>(null);

  // Auth & Platform Modal state
  const [currentUser, setCurrentUser] = useState<AuthUserProfile | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [showPlatformUpdateModal, setShowPlatformUpdateModal] = useState(false);
  const [showSuperAdminModal, setShowSuperAdminModal] = useState(false);

  // SaaS Subscription & Integrations Modal states
  const [subscription, setSubscription] = useState<any>(null);
  const [showSubscriptionModal, setShowSubscriptionModal] = useState(false);
  const [showDarajaModal, setShowDarajaModal] = useState(false);

  const showToast = (
    title: string,
    desc: string,
    type: 'success' | 'info' = 'success',
    actionUrl?: string,
    actionLabel?: string
  ) => {
    setToastMessage({ title, desc, type, actionUrl, actionLabel });
    setTimeout(() => setToastMessage(null), actionUrl ? 9000 : 4500);
  };

  const getDefaultScreenForRole = (role?: string): ScreenType => {
    const r = (role || '').toLowerCase();
    if (r.includes('cashier')) return 'sales-pos';
    return 'dashboard';
  };

  const loadData = useCallback(async (openingFloat?: number) => {
    try {
      const [prodsData, farmersData, txData, shiftData, inwData, subData] = await Promise.all([
        api.getProducts(undefined, searchQuery),
        api.getFarmers(undefined, undefined, searchQuery),
        api.getTransactions(),
        api.getShiftSummary(openingFloat),
        api.getInwardLines(),
        api.getSubscription().catch(() => null),
      ]);

      setProducts(prodsData);
      setFarmers(farmersData);
      setTransactions(txData);
      setShiftSummary(shiftData);
      setDenominations(Array.isArray(shiftData?.denominations) ? shiftData.denominations : []);
      setInwardLines(inwData);
      if (subData) setSubscription(subData);
    } catch (err: any) {
      console.error('Error loading API data:', err);
    }
  }, [searchQuery]);

  // Verify HttpOnly session cookie securely on mount (no localStorage JWT!)
  useEffect(() => {
    let mounted = true;
    api
      .getSession()
      .then((res) => {
        if (!mounted) return;
        setCurrentUser(res.user);
        setCurrentScreen(getDefaultScreenForRole(res.user.role));
        setShowLoginModal(false);
        setAuthChecked(true);
      })
      .catch(() => {
        if (!mounted) return;
        setCurrentUser(null);
        setShowLoginModal(true);
        setAuthChecked(true);
      });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (currentUser) {
      loadData();
    }
  }, [currentUser, loadData]);

  // Global Keyboard Shortcut Listeners (F1, F2, F3, F4)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault();
        setCurrentScreen('sales-pos');
      } else if (e.key === 'F1' && currentScreen === 'sales-pos') {
        e.preventDefault();
        setCart([]);
        showToast('Cart Cleared', 'Sale ticket emptied');
      } else if (e.key === 'F3') {
        e.preventDefault();
        const searchInput = document.querySelector('input[placeholder*="Search"]') as HTMLInputElement;
        if (searchInput) searchInput.focus();
      } else if (e.key === 'F4') {
        e.preventDefault();
        setCurrentScreen('farmers-acreage-advisory');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentScreen]);

  const handleAddToCart = (product: ProductItem) => {
    setCart((prev) => {
      const existing = prev.find((item) => item.product.id === product.id);
      if (existing) {
        return prev.map((item) =>
          item.product.id === product.id ? { ...item, quantity: item.quantity + 1 } : item
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
    showToast('Added to Cart', `${product.name} added to current sale ticket.`);
  };

  const handleUpdateCartQty = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.product.id === productId) {
            const newQty = Math.round((item.quantity + delta) * 100) / 100;
            return newQty > 0 ? { ...item, quantity: newQty } : null;
          }
          return item;
        })
        .filter(Boolean) as CartItem[]
    );
  };

  const handleSetCartQty = (productId: string, qty: number) => {
    setCart((prev) =>
      prev.map((item) => (item.product.id === productId ? { ...item, quantity: qty } : item))
    );
  };

  const handleRemoveFromCart = (productId: string) => {
    setCart((prev) => prev.filter((item) => item.product.id !== productId));
  };

  const handleClearCart = () => {
    setCart([]);
  };

  const handlePushPrescriptionToCart = (items: { product: ProductItem; quantity: number }[]) => {
    setCart((prev) => {
      const updated = [...prev];
      items.forEach(({ product, quantity }) => {
        const index = updated.findIndex((i) => i.product.id === product.id);
        if (index > -1) {
          updated[index].quantity += quantity;
        } else {
          updated.push({ product, quantity });
        }
      });
      return updated;
    });
    showToast('Field Prescription Loaded', `${items.length} prescribed products loaded into POS Counter cart.`);
  };

  const handleCompleteSale = async ({
    cart,
    farmer,
    paymentMethod,
    mpesaPhone,
    mpesaManualCode,
    sendSms,
  }: {
    cart: CartItem[];
    farmer: FarmerRecord | null;
    paymentMethod: 'M-Pesa' | 'Cash' | 'Credit';
    mpesaPhone: string;
    mpesaManualCode?: string;
    cashTendered: number;
    sendSms: boolean;
  }): Promise<boolean> => {
    try {
      let channelRef: string | undefined = mpesaManualCode || undefined;
      let mpesaMode: 'manual_code' | 'stk_pending' = 'manual_code';

      if (paymentMethod === 'M-Pesa' && subscription?.darajaConfigured) {
        const stkResult = await api.initiateStkPush({
          phone: mpesaPhone,
          amount: cart.reduce((acc, item) => acc + item.product.retailPrice * item.quantity, 0),
          accountReference: farmer?.name?.slice(0, 10) || 'COUNTER',
        });
        if (stkResult.success && stkResult.checkoutRequestId) {
          channelRef = stkResult.checkoutRequestId;
          mpesaMode = 'stk_pending';
        } else {
          throw new Error(stkResult.error || stkResult.customerMessage || 'STK Push failed');
        }
      }

      const checkoutResult = await api.checkoutSale({
        items: cart.map((i) => ({ productId: i.product.id, quantity: i.quantity })),
        farmerId: farmer?.id,
        paymentMethod,
        mpesaPhone,
        mpesaMode,
        channelRef,
        sendSms,
      });

      setLastReceipt(checkoutResult);
      await loadData();
      setCart([]);
      showToast(
        `Sale Recorded (${checkoutResult.transactionId})`,
        `KES ${checkoutResult.totalAmount.toLocaleString()} (${checkoutResult.status}) via ${paymentMethod}.`,
        'success',
        checkoutResult.smsResult?.whatsappUrl,
        checkoutResult.smsResult?.mode === 'queued_no_keys' ? 'Send WhatsApp Receipt' : undefined
      );
      return true;
    } catch (err: any) {
      showToast('Sale Failed', err.message || 'Error processing sale', 'info');
      return false;
    }
  };

  const handleRecordRepayment = async (
    farmerId: string,
    amount: number,
    channel: string,
    ref: string
  ) => {
    const farmer = farmers.find((f) => f.id === farmerId);
    if (!farmer) return;

    try {
      const updated = await api.updateFarmer(farmerId, { repaymentAmount: amount });

      await api.createTransaction({
        type: 'Farmer Credit Repayment',
        farmerName: `${farmer.name} (Repayment)`,
        agriculturalBlock: farmer.location,
        itemsSummary: `Credit Repayment - Ref #${ref}`,
        totalAmount: amount,
        channel: channel as any,
        channelRef: ref,
        status: 'Cleared',
      });

      await loadData();
      showToast(
        'Payment Recorded',
        `KES ${amount.toLocaleString()} credited to ${farmer.name}'s account.`,
        'success',
        updated?.smsResult?.whatsappUrl,
        updated?.smsResult?.mode === 'queued_no_keys' ? 'Send WhatsApp Receipt' : undefined
      );
    } catch (err: any) {
      showToast('Repayment Error', err.message, 'info');
    }
  };

  // REAL Backend Reminder API (Live Africa's Talking SMS when configured, or Outbox + 1-click WhatsApp fallback!)
  const handleSendSmsReminder = async (farmer: FarmerRecord) => {
    try {
      const res = await api.sendFarmerReminder(farmer.id);
      if (res.mode === 'live_sms') {
        showToast(
          'SMS Reminder Dispatched',
          `Live Africa's Talking SMS sent to ${farmer.name} (${res.recipient}) for KES ${farmer.outstandingBalance.toLocaleString()}.`
        );
      } else {
        showToast(
          'Reminder Queued (WhatsApp Ready)',
          `Saved to SMS Outbox for ${farmer.name}. Click below to send instantly via WhatsApp (KES 0), or add Africa's Talking API keys in Integrations.`,
          'info',
          res.whatsappUrl,
          'Open WhatsApp Reminder'
        );
      }
    } catch (err: any) {
      showToast('Reminder Failed', err.message || 'Could not trigger reminder', 'info');
    }
  };

  const handleUpdateDenominationCount = async (denomination: string, count: number) => {
    try {
      const updated = await api.updateDenomination(denomination, count);
      setDenominations(updated);
      const summary = await api.getShiftSummary(shiftSummary?.openingFloat);
      setShiftSummary(summary);
    } catch (err: any) {
      console.error(err);
    }
  };

  const handleCommitGrnToInventory = async () => {
    try {
      const res = await api.commitGrn();
      await loadData();
      showToast('GRN Committed', res.message || 'Verified units added to dispensary stock ledger.');
    } catch (err: any) {
      showToast('GRN Error', err.message, 'info');
    }
  };

  const handleSignOut = async () => {
    try {
      await api.logout();
    } catch {}
    setCurrentUser(null);
    setSubscription(null);
    setShowLoginModal(true);
  };

  if (!authChecked) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#faf8ff] text-xs font-semibold text-gray-500">
        Loading AgroFlow workspace...
      </div>
    );
  }

  if (showLoginModal || !currentUser) {
    return (
      <LandingLoginPage
        onLoginSuccess={(user) => {
          setCurrentUser(user);
          setCurrentScreen(getDefaultScreenForRole(user.role));
          setShowLoginModal(false);
          showToast('Authenticated', `Signed in as ${user.name} (${user.role})`);
        }}
      />
    );
  }

  const activeStoreName = subscription?.storeName || currentUser.storeName || 'AgroFlow Store';

  return (
    <div className="flex min-h-screen bg-[#faf8ff] text-[#131b2e] antialiased">
      <Sidebar
        currentScreen={currentScreen}
        storeName={activeStoreName}
        userRole={currentUser.role}
        onNavigate={(screen) => {
          setCurrentScreen(screen);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        cartCount={cart.reduce((a, b) => a + b.quantity, 0)}
        expiringCount={products.filter((p) => p.daysToExpiry <= 30 || p.stockCount <= p.minStock).length}
        overdueCount={farmers.filter((f) => f.status === 'overdue' || (f.daysOverdue ?? 0) > 0).length}
        totalReceivables={farmers.reduce((sum, f) => sum + (f.outstandingBalance || 0), 0)}
        pendingGrnCount={inwardLines.length}
        onSignOut={handleSignOut}
        onOpenPlatformUpdate={() => setShowPlatformUpdateModal(true)}
        onOpenSubscriptionModal={() => setShowSubscriptionModal(true)}
        onOpenDarajaModal={() => setShowDarajaModal(true)}
        onOpenSuperAdminModal={() => setShowSuperAdminModal(true)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <Header
          currentScreen={currentScreen}
          onNavigate={setCurrentScreen}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          currentUser={currentUser}
          subscription={subscription}
          onOpenSubscriptionModal={() => setShowSubscriptionModal(true)}
        />

        <main className="flex-1 p-6 overflow-y-auto">
          {currentScreen === 'dashboard' && (
            <OverviewScreen
              onNavigate={setCurrentScreen}
              transactions={transactions}
              products={products}
              farmers={farmers}
              onOpenQuickSale={() => setCurrentScreen('sales-pos')}
              onSendSmsReminder={handleSendSmsReminder}
            />
          )}

          {currentScreen === 'sales-pos' && (
            <PosScreen
              products={products}
              cart={cart}
              onAddToCart={handleAddToCart}
              onUpdateCartQty={handleUpdateCartQty}
              onSetCartQty={handleSetCartQty}
              onRemoveFromCart={handleRemoveFromCart}
              onClearCart={handleClearCart}
              farmers={farmers}
              darajaConfigured={Boolean(subscription?.darajaConfigured)}
              storeTillNumber={subscription?.darajaShortcode || ''}
              lastReceipt={lastReceipt}
              onClearLastReceipt={() => setLastReceipt(null)}
              onCompleteSale={handleCompleteSale}
              isLocked={subscription?.subscriptionStatus === 'locked'}
              onOpenSubscriptionModal={() => setShowSubscriptionModal(true)}
            />
          )}

          {currentScreen === 'inventory-stock' && (
            <InventoryScreen
              products={products}
              onNavigate={setCurrentScreen}
              onOpenQuickSale={() => setCurrentScreen('sales-pos')}
              onReceiveStock={() => setCurrentScreen('suppliers-pos')}
              onRefreshData={() => loadData()}
            />
          )}

          {currentScreen === 'farmers-acreage-advisory' && (
            <FarmersScreen
              farmers={farmers}
              products={products}
              onNavigate={setCurrentScreen}
              onPushPrescriptionToCart={handlePushPrescriptionToCart}
              onRefreshData={() => loadData()}
            />
          )}

          {currentScreen === 'credit-debt-ledger' && (
            <CreditLedgerScreen
              farmers={farmers}
              onRecordRepayment={handleRecordRepayment}
              onSendSmsReminder={handleSendSmsReminder}
            />
          )}

          {currentScreen === 'shift-register-daily-close' && (
            <ShiftCloseScreen
              transactions={transactions}
              denominations={denominations}
              shiftSummary={shiftSummary}
              cashierName={currentUser.name}
              storeName={activeStoreName}
              onUpdateDenominationCount={handleUpdateDenominationCount}
              onRefreshShift={(flt) => loadData(flt)}
              onNavigate={setCurrentScreen}
            />
          )}

          {currentScreen === 'suppliers-pos' && (
            <SuppliersScreen
              inwardLines={inwardLines}
              onCommitGrnToInventory={handleCommitGrnToInventory}
              onNavigate={setCurrentScreen}
            />
          )}
        </main>
      </div>

      {/* Global Toast Notification (supports 1-click WhatsApp action link!) */}
      {toastMessage && (
        <div className="fixed bottom-5 right-5 z-50 bg-[#003b1b] text-white px-4 py-3 rounded-xl shadow-2xl border border-[#87c695]/40 flex items-start gap-3 max-w-sm print:hidden">
          <span className="material-symbols-outlined text-[#87c695] text-xl mt-0.5">
            {toastMessage.type === 'info' ? 'info' : 'check_circle'}
          </span>
          <div className="flex-1">
            <div className="text-xs font-bold text-white">{toastMessage.title}</div>
            <div className="text-[11px] text-[#87c695] mt-0.5 leading-snug">{toastMessage.desc}</div>
            {toastMessage.actionUrl && toastMessage.actionLabel && (
              <a
                href={toastMessage.actionUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-block mt-2 px-3 py-1 bg-[#11bf36] hover:bg-[#0ea82f] text-white font-bold text-[11px] rounded-lg"
              >
                {toastMessage.actionLabel} →
              </a>
            )}
          </div>
          <button onClick={() => setToastMessage(null)} className="text-white/60 hover:text-white text-sm cursor-pointer">
            ✕
          </button>
        </div>
      )}

      <LoginModal
        isOpen={showLoginModal}
        onLoginSuccess={(user) => {
          setCurrentUser(user);
          setCurrentScreen(getDefaultScreenForRole(user.role));
          setShowLoginModal(false);
          showToast('Authenticated', `Signed in as ${user.name} (${user.role})`);
        }}
      />

      <PlatformUpdateModal
        isOpen={showPlatformUpdateModal}
        onClose={() => setShowPlatformUpdateModal(false)}
      />

      <SubscriptionModal
        isOpen={showSubscriptionModal}
        onClose={() => setShowSubscriptionModal(false)}
        subscription={subscription}
        userRole={currentUser.role}
        onRefresh={() => {
          loadData();
          showToast('License Refreshed', 'Store subscription status updated.');
        }}
      />

      <DarajaSettingsModal
        isOpen={showDarajaModal}
        onClose={() => setShowDarajaModal(false)}
        onSettingsSaved={() => {
          loadData();
          showToast('Integrations Saved', 'M-Pesa / SMS gateway settings encrypted & updated.');
        }}
      />

      {currentUser.role === 'super_admin' && (
        <SuperAdminModal
          isOpen={showSuperAdminModal}
          onClose={() => setShowSuperAdminModal(false)}
          onRefreshParent={() => loadData()}
        />
      )}
    </div>
  );
}
