export type DarajaAccountType = 'BuyGoods' | 'Paybill';

export interface DarajaStkRequest {
  phone: string;
  amount: number;
  accountReference: string;
  transactionDesc?: string;
  darajaType?: DarajaAccountType;
  /** For BuyGoods: BusinessShortCode is Head Office / Store Number, PartyB is Till Number */
  storeNumber?: string;
  /** Till Number (BuyGoods) or Paybill Shortcode (Paybill) */
  shortcode?: string;
  passkey?: string;
  consumerKey?: string;
  consumerSecret?: string;
  callbackUrl?: string;
}

export interface DarajaStkResponse {
  success: boolean;
  mode?: 'live' | 'not_configured' | 'error';
  merchantRequestId: string;
  checkoutRequestId: string;
  responseCode: string;
  responseDescription: string;
  customerMessage: string;
  error?: string;
}

export function isPlaceholderSecret(value?: string | null): boolean {
  if (!value || value.trim() === '') return true;
  const v = value.trim().toLowerCase();
  return (
    v.startsWith('your-') ||
    v.startsWith('replace-') ||
    v === 'placeholder' ||
    v === 'changeme' ||
    v === 'example'
  );
}

export function formatKenyanPhone(phone: string): string {
  let clean = String(phone || '').replace(/[^\d]/g, '');
  if (clean.startsWith('0') && clean.length === 10) {
    clean = `254${clean.substring(1)}`;
  } else if ((clean.startsWith('7') || clean.startsWith('1')) && clean.length === 9) {
    clean = `254${clean}`;
  }
  return clean;
}

export function getDarajaConfigStatus(overrides?: {
  shortcode?: string | null;
  passkey?: string | null;
  consumerKey?: string | null;
  consumerSecret?: string | null;
}): { configured: boolean; missing: string[]; environment: 'production' | 'sandbox' } {
  const shortcode = overrides?.shortcode || process.env.DARAJA_SHORTCODE;
  const passkey = overrides?.passkey || process.env.DARAJA_PASSKEY;
  const consumerKey = overrides?.consumerKey || process.env.DARAJA_CONSUMER_KEY;
  const consumerSecret = overrides?.consumerSecret || process.env.DARAJA_CONSUMER_SECRET;

  const missing: string[] = [];
  if (isPlaceholderSecret(shortcode)) missing.push('DARAJA_SHORTCODE');
  if (isPlaceholderSecret(passkey)) missing.push('DARAJA_PASSKEY');
  if (isPlaceholderSecret(consumerKey)) missing.push('DARAJA_CONSUMER_KEY');
  if (isPlaceholderSecret(consumerSecret)) missing.push('DARAJA_CONSUMER_SECRET');

  return {
    configured: missing.length === 0,
    missing,
    environment: process.env.DARAJA_ENVIRONMENT === 'production' ? 'production' : 'sandbox',
  };
}

export async function getDarajaAccessToken(customKey?: string, customSecret?: string): Promise<string | null> {
  const key = !isPlaceholderSecret(customKey) ? customKey!.trim() : process.env.DARAJA_CONSUMER_KEY;
  const secret = !isPlaceholderSecret(customSecret) ? customSecret!.trim() : process.env.DARAJA_CONSUMER_SECRET;

  if (isPlaceholderSecret(key) || isPlaceholderSecret(secret)) {
    return null;
  }

  const env = process.env.DARAJA_ENVIRONMENT === 'production' ? 'api' : 'sandbox';
  const url = `https://${env}.safaricom.co.ke/oauth/v1/generate?grant_type=client_credentials`;
  const auth = Buffer.from(`${key}:${secret}`).toString('base64');

  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Basic ${auth}`,
      },
    });

    if (!res.ok) return null;
    const data = await res.json();
    return data.access_token || null;
  } catch {
    return null;
  }
}

export async function initiateDarajaStkPush(params: DarajaStkRequest): Promise<DarajaStkResponse> {
  const configStatus = getDarajaConfigStatus({
    shortcode: params.shortcode,
    passkey: params.passkey,
    consumerKey: params.consumerKey,
    consumerSecret: params.consumerSecret,
  });

  if (!configStatus.configured) {
    return {
      success: false,
      mode: 'not_configured',
      merchantRequestId: '',
      checkoutRequestId: '',
      responseCode: 'NOT_CONFIGURED',
      responseDescription: `Daraja API keys not configured (${configStatus.missing.join(', ')}).`,
      customerMessage:
        'Safaricom Daraja API keys are not connected yet. Record the M-Pesa Confirmation Code manually, or plug in your Daraja credentials in Settings -> Integrations / .env.',
      error: `Daraja API not configured (missing: ${configStatus.missing.join(', ')}).`,
    };
  }

  const shortcode = (!isPlaceholderSecret(params.shortcode) ? params.shortcode! : process.env.DARAJA_SHORTCODE!).trim();
  const passkey = (!isPlaceholderSecret(params.passkey) ? params.passkey! : process.env.DARAJA_PASSKEY!).trim();
  const darajaType: DarajaAccountType = params.darajaType === 'Paybill' ? 'Paybill' : 'BuyGoods';
  const businessShortCode =
    darajaType === 'BuyGoods' && !isPlaceholderSecret(params.storeNumber)
      ? params.storeNumber!.trim()
      : shortcode;
  const transactionType =
    darajaType === 'BuyGoods' ? 'CustomerBuyGoodsOnline' : 'CustomerPayBillOnline';

  const token = await getDarajaAccessToken(params.consumerKey, params.consumerSecret);
  if (!token) {
    return {
      success: false,
      mode: 'error',
      merchantRequestId: '',
      checkoutRequestId: '',
      responseCode: '401',
      responseDescription: 'Unable to authenticate with Safaricom Daraja API.',
      customerMessage: 'M-Pesa authorization failed. Verify Daraja Consumer Key and Secret.',
      error: 'Authentication failed: Invalid DARAJA_CONSUMER_KEY or DARAJA_CONSUMER_SECRET.',
    };
  }

  const env = configStatus.environment === 'production' ? 'api' : 'sandbox';
  const formattedPhone = formatKenyanPhone(params.phone);
  if (!/^254[17]\d{8}$/.test(formattedPhone)) {
    return {
      success: false,
      mode: 'error',
      merchantRequestId: '',
      checkoutRequestId: '',
      responseCode: '400',
      responseDescription: 'Invalid Kenyan M-Pesa phone number format.',
      customerMessage: 'Enter a valid Safaricom number (e.g. 0712345678 or 254712345678).',
      error: 'Invalid Kenyan M-Pesa phone number.',
    };
  }

  const timestamp = new Date().toISOString().replace(/[^0-9]/g, '').slice(0, 14);
  const password = Buffer.from(`${businessShortCode}${passkey}${timestamp}`).toString('base64');

  const defaultBaseUrl = (process.env.APP_URL || 'https://agroflow.co.ke').replace(/\/+$/, '');
  const webhookSecret = process.env.DARAJA_WEBHOOK_SECRET;
  const defaultCallback = webhookSecret
    ? `${defaultBaseUrl}/api/payments/mpesa/callback?secret=${encodeURIComponent(webhookSecret)}`
    : `${defaultBaseUrl}/api/payments/mpesa/callback`;

  const callbackUrl = params.callbackUrl || process.env.DARAJA_CALLBACK_URL || defaultCallback;

  try {
    const url = `https://${env}.safaricom.co.ke/mpesa/stkpush/v1/processrequest`;
    const payload = {
      BusinessShortCode: businessShortCode,
      Password: password,
      Timestamp: timestamp,
      TransactionType: transactionType,
      Amount: Math.max(1, Math.round(params.amount)),
      PartyA: formattedPhone,
      PartyB: shortcode,
      PhoneNumber: formattedPhone,
      CallBackURL: callbackUrl,
      AccountReference: params.accountReference.replace(/[^a-zA-Z0-9_-]/g, '').substring(0, 12) || 'AGROFLOW',
      TransactionDesc: (params.transactionDesc || 'AgroFlow Payment').substring(0, 13),
    };

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const data = await res.json();
    if (res.ok && data.ResponseCode === '0') {
      return {
        success: true,
        mode: 'live',
        merchantRequestId: data.MerchantRequestID,
        checkoutRequestId: data.CheckoutRequestID,
        responseCode: data.ResponseCode,
        responseDescription: data.ResponseDescription,
        customerMessage: data.CustomerMessage || 'STK Push prompt dispatched to customer.',
      };
    }

    return {
      success: false,
      mode: 'error',
      merchantRequestId: data.MerchantRequestID || '',
      checkoutRequestId: data.CheckoutRequestID || '',
      responseCode: data.ResponseCode || '500',
      responseDescription: data.ResponseDescription || 'STK push rejected by Safaricom.',
      customerMessage: data.CustomerMessage || 'Failed to initiate STK push.',
      error: data.errorMessage || data.ResponseDescription,
    };
  } catch (err: any) {
    return {
      success: false,
      mode: 'error',
      merchantRequestId: '',
      checkoutRequestId: '',
      responseCode: '500',
      responseDescription: err.message || 'Network error communicating with Safaricom.',
      customerMessage: 'Network error connecting to M-Pesa gateway.',
      error: err.message,
    };
  }
}
