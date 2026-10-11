import { ProductItem, FarmerRecord, ShiftTransaction, DenominationTally, InwardLineItem } from '../types';

class ApiService {
  private getToken(): string | null {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('agroflow_token');
    }
    return null;
  }

  private async ensureHeaders(): Promise<HeadersInit> {
    const token = this.getToken();
    return {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  }

  private async handleResponse<T>(res: Response, defaultErrorMsg: string): Promise<T> {
    if (!res.ok) {
      let msg = defaultErrorMsg;
      try {
        const data = await res.json();
        if (data.error) msg = data.error;
      } catch (e) {}
      throw new Error(msg);
    }
    return res.json() as Promise<T>;
  }

  async login(username: string, password: string) {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    return this.handleResponse<{ token: string; user: any }>(res, 'Login failed');
  }

  async verifyPin(pin: string) {
    const headers = await this.ensureHeaders();
    const res = await fetch('/api/auth/verify-pin', {
      method: 'POST',
      headers,
      body: JSON.stringify({ pin }),
    });
    return this.handleResponse<{ valid: boolean; managerName?: string }>(res, 'Invalid PIN');
  }

  async getProducts(category?: string, search?: string): Promise<ProductItem[]> {
    const params = new URLSearchParams();
    if (category) params.append('category', category);
    if (search) params.append('search', search);

    const headers = await this.ensureHeaders();
    const res = await fetch(`/api/products?${params.toString()}`, { headers });
    return this.handleResponse<ProductItem[]>(res, 'Failed to fetch products');
  }

  async updateProduct(id: string, updates: { stockCount?: number; retailPrice?: number }) {
    const headers = await this.ensureHeaders();
    const res = await fetch(`/api/products/${id}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify(updates),
    });
    return this.handleResponse<ProductItem>(res, 'Failed to update product');
  }

  async createProduct(product: Partial<ProductItem>): Promise<{ success: boolean; id: string }> {
    const headers = await this.ensureHeaders();
    const res = await fetch('/api/products', {
      method: 'POST',
      headers,
      body: JSON.stringify(product),
    });
    return this.handleResponse<{ success: boolean; id: string }>(res, 'Failed to create product');
  }

  async getFarmers(status?: string, coop?: string, search?: string): Promise<FarmerRecord[]> {
    const params = new URLSearchParams();
    if (status) params.append('status', status);
    if (coop) params.append('coop', coop);
    if (search) params.append('search', search);

    const headers = await this.ensureHeaders();
    const res = await fetch(`/api/farmers?${params.toString()}`, { headers });
    return this.handleResponse<FarmerRecord[]>(res, 'Failed to fetch farmers');
  }

  async createFarmer(farmer: Partial<FarmerRecord>): Promise<{ success: boolean; id: string }> {
    const headers = await this.ensureHeaders();
    const res = await fetch('/api/farmers', {
      method: 'POST',
      headers,
      body: JSON.stringify(farmer),
    });
    return this.handleResponse<{ success: boolean; id: string }>(res, 'Failed to register farmer');
  }

  async updateFarmer(id: string, updates: { repaymentAmount?: number; addCreditAmount?: number; creditLimit?: number }) {
    const headers = await this.ensureHeaders();
    const res = await fetch(`/api/farmers/${id}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify(updates),
    });
    return this.handleResponse<FarmerRecord>(res, 'Failed to update farmer record');
  }

  async getTransactions(): Promise<ShiftTransaction[]> {
    const headers = await this.ensureHeaders();
    const res = await fetch('/api/transactions', { headers });
    return this.handleResponse<ShiftTransaction[]>(res, 'Failed to fetch transactions');
  }

  async checkoutSale(payload: {
    items: Array<{ productId: string; quantity: number }>;
    farmerId?: string;
    paymentMethod: 'Cash' | 'M-Pesa' | 'Credit';
    mpesaPhone?: string;
    channelRef?: string;
    sendSms?: boolean;
  }) {
    const headers = await this.ensureHeaders();
    const res = await fetch('/api/sales/checkout', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    return this.handleResponse<{
      success: boolean;
      transactionId: string;
      totalAmount: number;
      paymentMethod: string;
      channelRef?: string;
      status: string;
      itemsSummary: string;
    }>(res, 'Failed to complete sale checkout');
  }

  async initiateStkPush(data: { phone: string; amount: number; storeId?: string; accountReference?: string }) {
    const headers = await this.ensureHeaders();
    const res = await fetch('/api/payments/mpesa/stk-push', {
      method: 'POST',
      headers,
      body: JSON.stringify(data),
    });
    return this.handleResponse<{
      success: boolean;
      checkoutRequestId: string;
      customerMessage: string;
      isSimulated?: boolean;
    }>(res, 'Failed to initiate M-Pesa STK push');
  }

  async createTransaction(tx: Partial<ShiftTransaction>): Promise<ShiftTransaction> {
    const headers = await this.ensureHeaders();
    const res = await fetch('/api/transactions', {
      method: 'POST',
      headers,
      body: JSON.stringify(tx),
    });
    return this.handleResponse<ShiftTransaction>(res, 'Failed to create transaction');
  }

  async getDenominations(): Promise<DenominationTally[]> {
    const headers = await this.ensureHeaders();
    const res = await fetch('/api/shift', { headers });
    return this.handleResponse<DenominationTally[]>(res, 'Failed to fetch shift denominations');
  }

  async updateDenomination(denomination: string, count: number): Promise<DenominationTally[]> {
    const headers = await this.ensureHeaders();
    const res = await fetch('/api/shift', {
      method: 'PUT',
      headers,
      body: JSON.stringify({ denomination, count }),
    });
    return this.handleResponse<DenominationTally[]>(res, 'Failed to update denomination count');
  }

  async lockShift(pin: string, cashierName: string) {
    const headers = await this.ensureHeaders();
    const res = await fetch('/api/shift', {
      method: 'POST',
      headers,
      body: JSON.stringify({ pin, cashierName }),
    });
    return this.handleResponse<{ success: boolean; message: string }>(res, 'Failed to lock shift');
  }

  async getInwardLines(): Promise<InwardLineItem[]> {
    const headers = await this.ensureHeaders();
    const res = await fetch('/api/suppliers', { headers });
    return this.handleResponse<InwardLineItem[]>(res, 'Failed to fetch inward lines');
  }

  async commitGrn() {
    const headers = await this.ensureHeaders();
    const res = await fetch('/api/suppliers', {
      method: 'POST',
      headers,
    });
    return this.handleResponse<{ success: boolean; message: string }>(res, 'Failed to commit GRN to inventory');
  }

  async getSystemStatus() {
    const headers = await this.ensureHeaders();
    const res = await fetch('/api/system', { headers });
    return this.handleResponse<any>(res, 'Failed to fetch system status');
  }

  async runMigrations() {
    const headers = await this.ensureHeaders();
    const res = await fetch('/api/system', {
      method: 'POST',
      headers,
      body: JSON.stringify({ action: 'run_migrations' }),
    });
    return this.handleResponse<any>(res, 'Failed to run migrations');
  }

  async getBackup() {
    const headers = await this.ensureHeaders();
    const res = await fetch('/api/system?action=backup', { headers });
    return this.handleResponse<any>(res, 'Failed to export backup');
  }

  async restoreBackup(backupData: any) {
    const headers = await this.ensureHeaders();
    const res = await fetch('/api/system', {
      method: 'POST',
      headers,
      body: JSON.stringify({ action: 'restore', backupData }),
    });
    return this.handleResponse<any>(res, 'Failed to restore backup');
  }

  async getAuditLogs() {
    const headers = await this.ensureHeaders();
    const res = await fetch('/api/system?action=audit_logs', { headers });
    return this.handleResponse<any[]>(res, 'Failed to fetch audit logs');
  }

  async getUsers() {
    const headers = await this.ensureHeaders();
    const res = await fetch('/api/users', { headers });
    return this.handleResponse<any[]>(res, 'Failed to fetch users');
  }

  async createUser(userData: { username: string; name: string; role: string; password: string; pin?: string }) {
    const headers = await this.ensureHeaders();
    const res = await fetch('/api/users', {
      method: 'POST',
      headers,
      body: JSON.stringify(userData),
    });
    return this.handleResponse<any>(res, 'Failed to create user');
  }

  async deleteUser(id: string) {
    const headers = await this.ensureHeaders();
    const res = await fetch(`/api/users?id=${id}`, {
      method: 'DELETE',
      headers,
    });
    return this.handleResponse<any>(res, 'Failed to delete user');
  }

  // --- SaaS Subscription & Micro-Billing (Dynamic Rate) ---
  async getSubscription(storeId = 'store-01') {
    const headers = await this.ensureHeaders();
    const res = await fetch(`/api/saas/subscription?storeId=${storeId}`, { headers });
    return this.handleResponse<{
      storeId: string;
      storeName: string;
      ownerPhone: string;
      dailyRate: number;
      walletBalance: number;
      licensedUntil: string;
      daysRemaining: number;
      subscriptionStatus: 'active' | 'grace_period' | 'locked';
      darajaConfigured: boolean;
      darajaShortcode: string;
      darajaType: string;
      packages: {
        oneDay: { days: number; amount: number; label: string };
        oneWeek: { days: number; amount: number; label: string };
        oneMonth: { days: number; amount: number; label: string; savingsPercent?: number };
      };
    }>(res, 'Failed to fetch subscription status');
  }

  async updateSubscriptionRate(dailyRate: number, pin: string, storeId = 'store-01') {
    const headers = await this.ensureHeaders();
    const res = await fetch('/api/saas/subscription', {
      method: 'PUT',
      headers,
      body: JSON.stringify({ storeId, dailyRate, pin }),
    });
    return this.handleResponse<{ success: boolean; message: string }>(res, 'Failed to update daily rate');
  }

  async topupSubscription(amount: number, phone: string, simulateInstantSuccess = false, storeId = 'store-01') {
    const headers = await this.ensureHeaders();
    const res = await fetch('/api/saas/topup', {
      method: 'POST',
      headers,
      body: JSON.stringify({ storeId, amount, phone, simulateInstantSuccess }),
    });
    return this.handleResponse<{
      success: boolean;
      instantSettled?: boolean;
      checkoutRequestId: string;
      daysAdded?: number;
      message: string;
    }>(res, 'Failed to initiate SaaS recharge');
  }

  // --- Tenant Daraja API Credentials ---
  async getDarajaSettings(storeId = 'store-01') {
    const headers = await this.ensureHeaders();
    const res = await fetch(`/api/settings/daraja?storeId=${storeId}`, { headers });
    return this.handleResponse<{
      darajaType: 'BuyGoods' | 'Paybill';
      shortcode: string;
      consumerKeyMasked: string;
      consumerSecretMasked: string;
      passkeyMasked: string;
      hasConsumerKey: boolean;
      hasConsumerSecret: boolean;
      hasPasskey: boolean;
      isConfigured: boolean;
    }>(res, 'Failed to fetch Daraja settings');
  }

  async saveDarajaSettings(data: {
    shortcode: string;
    darajaType: 'BuyGoods' | 'Paybill';
    consumerKey?: string;
    consumerSecret?: string;
    passkey?: string;
    pin: string;
    storeId?: string;
  }) {
    const headers = await this.ensureHeaders();
    const res = await fetch('/api/settings/daraja', {
      method: 'POST',
      headers,
      body: JSON.stringify(data),
    });
    return this.handleResponse<{ success: boolean; message: string; shortcode: string }>(
      res,
      'Failed to save Daraja settings'
    );
  }

  async testDarajaSettings(shortcode?: string, storeId = 'store-01') {
    const headers = await this.ensureHeaders();
    const res = await fetch('/api/settings/daraja/test', {
      method: 'POST',
      headers,
      body: JSON.stringify({ storeId, shortcode }),
    });
    return this.handleResponse<{ success: boolean; mode: string; message: string }>(
      res,
      'Failed to test Daraja credentials'
    );
  }
}

export const api = new ApiService();
