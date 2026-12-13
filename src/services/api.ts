import {
  ProductItem,
  FarmerRecord,
  ShiftTransaction,
  DenominationTally,
  ShiftSummary,
  InwardLineItem,
  AuthUserProfile,
  CompletedReceipt,
} from '../types';

class ApiService {
  private baseHeaders(): HeadersInit {
    return {
      'Content-Type': 'application/json',
    };
  }

  private async request<T>(url: string, init: RequestInit = {}, defaultErrorMsg = 'Request failed'): Promise<T> {
    const res = await fetch(url, {
      ...init,
      credentials: 'same-origin',
      headers: {
        ...this.baseHeaders(),
        ...(init.headers || {}),
      },
    });

    if (!res.ok) {
      let msg = defaultErrorMsg;
      try {
        const data = await res.json();
        if (data.error) msg = data.error;
      } catch {}
      throw new Error(msg);
    }

    return res.json() as Promise<T>;
  }

  // --- Auth & Store Onboarding ---
  async getSession() {
    return this.request<{ user: AuthUserProfile }>('/api/auth/me', { method: 'GET' }, 'Not authenticated');
  }

  async login(username: string, password: string) {
    return this.request<{ user: AuthUserProfile }>(
      '/api/auth/login',
      { method: 'POST', body: JSON.stringify({ username, password }) },
      'Login failed'
    );
  }

  async signupStore(payload: {
    storeName: string;
    county: string;
    ownerName: string;
    ownerPhone: string;
    username: string;
    email?: string;
    password: string;
    managerPin: string;
    loadStarterCatalog?: boolean;
  }) {
    return this.request<{ success: boolean; seededProducts: number; user: AuthUserProfile }>(
      '/api/auth/signup',
      { method: 'POST', body: JSON.stringify(payload) },
      'Store registration failed'
    );
  }

  async logout() {
    return this.request<{ success: boolean }>('/api/auth/logout', { method: 'POST' }, 'Logout failed');
  }

  async verifyPin(pin: string) {
    return this.request<{ valid: boolean; managerName?: string }>(
      '/api/auth/verify-pin',
      { method: 'POST', body: JSON.stringify({ pin }) },
      'Invalid PIN'
    );
  }

  // --- Inventory ---
  async getProducts(category?: string, search?: string): Promise<ProductItem[]> {
    const params = new URLSearchParams();
    if (category) params.append('category', category);
    if (search) params.append('search', search);
    return this.request<ProductItem[]>(`/api/products?${params.toString()}`, {}, 'Failed to fetch products');
  }

  async updateProduct(id: string, updates: { stockCount?: number; retailPrice?: number }) {
    return this.request<ProductItem>(
      `/api/products/${id}`,
      { method: 'PUT', body: JSON.stringify(updates) },
      'Failed to update product'
    );
  }

  async createProduct(product: Partial<ProductItem>): Promise<{ success: boolean; id: string }> {
    return this.request<{ success: boolean; id: string }>(
      '/api/products',
      { method: 'POST', body: JSON.stringify(product) },
      'Failed to create product'
    );
  }

  // --- Farmers & Reminders ---
  async getFarmers(status?: string, coop?: string, search?: string): Promise<FarmerRecord[]> {
    const params = new URLSearchParams();
    if (status) params.append('status', status);
    if (coop) params.append('coop', coop);
    if (search) params.append('search', search);
    return this.request<FarmerRecord[]>(`/api/farmers?${params.toString()}`, {}, 'Failed to fetch farmers');
  }

  async createFarmer(farmer: Partial<FarmerRecord>): Promise<{ success: boolean; id: string }> {
    return this.request<{ success: boolean; id: string }>(
      '/api/farmers',
      { method: 'POST', body: JSON.stringify(farmer) },
      'Failed to register farmer'
    );
  }

  async updateFarmer(id: string, updates: { repaymentAmount?: number; addCreditAmount?: number; creditLimit?: number }) {
    return this.request<FarmerRecord & { smsResult?: any }>(
      `/api/farmers/${id}`,
      { method: 'PUT', body: JSON.stringify(updates) },
      'Failed to update farmer record'
    );
  }

  async sendFarmerReminder(farmerId: string) {
    return this.request<{
      success: boolean;
      mode: 'live_sms' | 'queued_no_keys' | 'failed';
      outboxId: string;
      recipient: string;
      status: string;
      whatsappUrl: string;
      error?: string;
    }>(`/api/farmers/${farmerId}/remind`, { method: 'POST' }, 'Failed to trigger reminder');
  }

  // --- POS & Transactions ---
  async getTransactions(): Promise<ShiftTransaction[]> {
    return this.request<ShiftTransaction[]>('/api/transactions', {}, 'Failed to fetch transactions');
  }

  async checkoutSale(payload: {
    items: Array<{ productId: string; quantity: number }>;
    farmerId?: string;
    paymentMethod: 'Cash' | 'M-Pesa' | 'Credit';
    mpesaPhone?: string;
    mpesaMode?: 'manual_code' | 'stk_pending';
    channelRef?: string;
    cashTendered?: number;
    sendSms?: boolean;
  }) {
    return this.request<{ success: boolean } & CompletedReceipt>(
      '/api/sales/checkout',
      { method: 'POST', body: JSON.stringify(payload) },
      'Failed to complete sale checkout'
    );
  }

  async initiateStkPush(data: { phone: string; amount: number; storeId?: string; accountReference?: string }) {
    return this.request<{
      success: boolean;
      mode?: 'live' | 'not_configured' | 'error';
      checkoutRequestId?: string;
      customerMessage?: string;
      error?: string;
    }>(
      '/api/payments/mpesa/stk-push',
      { method: 'POST', body: JSON.stringify(data) },
      'Failed to initiate M-Pesa STK push'
    );
  }

  async createTransaction(tx: Partial<ShiftTransaction>): Promise<ShiftTransaction> {
    return this.request<ShiftTransaction>(
      '/api/transactions',
      { method: 'POST', body: JSON.stringify(tx) },
      'Failed to create transaction'
    );
  }

  // --- Shift Close & Reconciliation ---
  async getShiftSummary(openingFloat?: number): Promise<ShiftSummary> {
    const qs = openingFloat !== undefined ? `?openingFloat=${openingFloat}` : '';
    return this.request<ShiftSummary>(`/api/shift${qs}`, {}, 'Failed to fetch shift summary');
  }

  async getDenominations(): Promise<DenominationTally[]> {
    const summary = await this.getShiftSummary();
    return Array.isArray(summary.denominations) ? summary.denominations : [];
  }

  async updateDenomination(denomination: string, count: number): Promise<DenominationTally[]> {
    return this.request<DenominationTally[]>(
      '/api/shift',
      { method: 'PUT', body: JSON.stringify({ denomination, count }) },
      'Failed to update denomination count'
    );
  }

  async lockShift(pin: string, openingFloat: number = 5000) {
    return this.request<any>(
      '/api/shift',
      { method: 'POST', body: JSON.stringify({ pin, openingFloat }) },
      'Failed to lock shift'
    );
  }

  // --- Suppliers / GRN ---
  async getInwardLines(): Promise<InwardLineItem[]> {
    return this.request<InwardLineItem[]>('/api/suppliers', {}, 'Failed to fetch inward lines');
  }

  async commitGrn() {
    return this.request<{ success: boolean; message: string }>(
      '/api/suppliers',
      { method: 'POST' },
      'Failed to commit GRN to inventory'
    );
  }

  // --- System & Staff ---
  async getSystemStatus() {
    return this.request<any>('/api/system', {}, 'Failed to fetch system status');
  }

  async runMigrations() {
    return this.request<any>(
      '/api/system',
      { method: 'POST', body: JSON.stringify({ action: 'run_migrations' }) },
      'Failed to run migrations'
    );
  }

  async getBackup() {
    return this.request<any>('/api/system?action=backup', {}, 'Failed to export backup');
  }

  async restoreBackup(backupData: any) {
    return this.request<any>(
      '/api/system',
      { method: 'POST', body: JSON.stringify({ action: 'restore', backupData }) },
      'Failed to restore backup'
    );
  }

  async getAuditLogs() {
    return this.request<any[]>('/api/system?action=audit_logs', {}, 'Failed to fetch audit logs');
  }

  async getUsers() {
    return this.request<any[]>('/api/users', {}, 'Failed to fetch users');
  }

  async createUser(userData: { username: string; name: string; role: string; password: string; pin?: string; email?: string }) {
    return this.request<any>(
      '/api/users',
      { method: 'POST', body: JSON.stringify(userData) },
      'Failed to create user'
    );
  }

  async deleteUser(id: string) {
    return this.request<any>(`/api/users?id=${encodeURIComponent(id)}`, { method: 'DELETE' }, 'Failed to delete user');
  }

  // --- SaaS Subscription & Manual Claim ---
  async getSubscription(storeId?: string) {
    const qs = storeId ? `?storeId=${encodeURIComponent(storeId)}` : '';
    return this.request<any>(`/api/saas/subscription${qs}`, {}, 'Failed to fetch subscription status');
  }

  async updateSubscriptionSettings(data: {
    storeId?: string;
    dailyRate?: number;
    planTier?: string;
    storeName?: string;
    ownerPhone?: string;
    county?: string;
    pin: string;
  }) {
    return this.request<{ success: boolean; message: string }>(
      '/api/saas/subscription',
      { method: 'PUT', body: JSON.stringify(data) },
      'Failed to update store settings'
    );
  }

  async topupSubscription(payload: {
    amount: number;
    phone: string;
    mode?: 'stk_push' | 'manual_claim';
    mpesaReceipt?: string;
    notes?: string;
    storeId?: string;
  }) {
    return this.request<any>(
      '/api/saas/topup',
      { method: 'POST', body: JSON.stringify(payload) },
      'Failed to submit license payment'
    );
  }

  // --- Super Admin (Platform Owner) ---
  async getSuperAdminOverview() {
    return this.request<any>('/api/saas/admin', {}, 'Failed to load Platform Owner console');
  }

  async superAdminAction(payload: Record<string, any>) {
    return this.request<any>(
      '/api/saas/admin',
      { method: 'POST', body: JSON.stringify(payload) },
      'Platform Owner action failed'
    );
  }

  // --- Integrations: Daraja + SMS ---
  async getDarajaSettings(storeId?: string) {
    const qs = storeId ? `?storeId=${encodeURIComponent(storeId)}` : '';
    return this.request<any>(`/api/settings/daraja${qs}`, {}, 'Failed to fetch Daraja settings');
  }

  async saveDarajaSettings(data: {
    shortcode: string;
    storeNumber?: string;
    darajaType: 'BuyGoods' | 'Paybill';
    consumerKey?: string;
    consumerSecret?: string;
    passkey?: string;
    pin: string;
    storeId?: string;
  }) {
    return this.request<any>(
      '/api/settings/daraja',
      { method: 'POST', body: JSON.stringify(data) },
      'Failed to save Daraja settings'
    );
  }

  async testDarajaSettings(shortcode?: string, storeId?: string) {
    return this.request<{ success: boolean; mode: string; message: string }>(
      '/api/settings/daraja/test',
      { method: 'POST', body: JSON.stringify({ storeId, shortcode }) },
      'Failed to test Daraja credentials'
    );
  }

  async getSmsSettings(storeId?: string) {
    const qs = storeId ? `?storeId=${encodeURIComponent(storeId)}` : '';
    return this.request<any>(`/api/settings/sms${qs}`, {}, 'Failed to fetch SMS settings');
  }

  async saveSmsSettings(data: {
    provider?: string;
    username: string;
    apiKey?: string;
    senderId?: string;
    pin: string;
    storeId?: string;
  }) {
    return this.request<any>(
      '/api/settings/sms',
      { method: 'POST', body: JSON.stringify(data) },
      'Failed to save SMS settings'
    );
  }
}

export const api = new ApiService();
