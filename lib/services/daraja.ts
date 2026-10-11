export interface DarajaStkRequest {
  phone: string;
  amount: number;
  accountReference: string;
  transactionDesc?: string;
  shortcode?: string;
  passkey?: string;
  consumerKey?: string;
  consumerSecret?: string;
  callbackUrl?: string;
}

export interface DarajaStkResponse {
  success: boolean;
  merchantRequestId: string;
  checkoutRequestId: string;
  responseCode: string;
  responseDescription: string;
  customerMessage: string;
  error?: string;
}

export async function getDarajaAccessToken(customKey?: string, customSecret?: string): Promise<string | null> {
  const key = customKey || process.env.DARAJA_CONSUMER_KEY;
  const secret = customSecret || process.env.DARAJA_CONSUMER_SECRET;

  if (!key || !secret) {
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
  const shortcode = params.shortcode || process.env.DARAJA_SHORTCODE;
  const passkey = params.passkey || process.env.DARAJA_PASSKEY;

  if (!shortcode || !passkey) {
    return {
      success: false,
      merchantRequestId: '',
      checkoutRequestId: '',
      responseCode: '400',
      responseDescription: 'Missing Daraja Shortcode or Passkey in configuration.',
      customerMessage: 'M-Pesa payment gateway is not fully configured in environment.',
      error: 'Missing DARAJA_SHORTCODE or DARAJA_PASSKEY.',
    };
  }

  const token = await getDarajaAccessToken(params.consumerKey, params.consumerSecret);
  if (!token) {
    return {
      success: false,
      merchantRequestId: '',
      checkoutRequestId: '',
      responseCode: '401',
      responseDescription: 'Unable to authenticate with Safaricom Daraja API.',
      customerMessage: 'M-Pesa authorization failed. Verify Daraja Consumer Key and Secret.',
      error: 'Authentication failed: Invalid DARAJA_CONSUMER_KEY or DARAJA_CONSUMER_SECRET.',
    };
  }

  const env = process.env.DARAJA_ENVIRONMENT === 'production' ? 'api' : 'sandbox';

  let formattedPhone = params.phone.replace(/\s+/g, '').replace('+', '');
  if (formattedPhone.startsWith('0')) {
    formattedPhone = `254${formattedPhone.substring(1)}`;
  } else if (formattedPhone.startsWith('7') || formattedPhone.startsWith('1')) {
    formattedPhone = `254${formattedPhone}`;
  }

  const timestamp = new Date().toISOString().replace(/[^0-9]/g, '').slice(0, 14);
  const password = Buffer.from(`${shortcode}${passkey}${timestamp}`).toString('base64');
  const callbackUrl =
    params.callbackUrl ||
    process.env.DARAJA_CALLBACK_URL ||
    `${process.env.APP_URL || 'https://agroflow.co.ke'}/api/payments/mpesa/callback`;

  try {
    const url = `https://${env}.safaricom.co.ke/mpesa/stkpush/v1/processrequest`;
    const payload = {
      BusinessShortCode: shortcode,
      Password: password,
      Timestamp: timestamp,
      TransactionType: 'CustomerPayBillOnline',
      Amount: Math.round(params.amount),
      PartyA: formattedPhone,
      PartyB: shortcode,
      PhoneNumber: formattedPhone,
      CallBackURL: callbackUrl,
      AccountReference: params.accountReference.substring(0, 12),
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
        merchantRequestId: data.MerchantRequestID,
        checkoutRequestId: data.CheckoutRequestID,
        responseCode: data.ResponseCode,
        responseDescription: data.ResponseDescription,
        customerMessage: data.CustomerMessage || 'STK Push prompt dispatched to customer.',
      };
    }

    return {
      success: false,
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
      merchantRequestId: '',
      checkoutRequestId: '',
      responseCode: '500',
      responseDescription: err.message || 'Network error communicating with Safaricom.',
      customerMessage: 'Network error connecting to M-Pesa gateway.',
      error: err.message,
    };
  }
}
