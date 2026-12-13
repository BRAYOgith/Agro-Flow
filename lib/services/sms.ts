import { execute, queryOne } from '@/lib/db/index';
import { decryptSecret } from '@/lib/crypto';
import { formatKenyanPhone, isPlaceholderSecret } from '@/lib/services/daraja';
import { logAudit } from '@/lib/audit';

export interface SendSmsOptions {
  storeId?: string;
  to: string;
  message: string;
  from?: string;
}

export interface SendSmsResult {
  success: boolean;
  mode: 'live_sms' | 'queued_no_keys' | 'failed';
  outboxId: string;
  messageId?: string;
  recipient: string;
  status: string;
  whatsappUrl: string;
  error?: string;
}

export interface SmsCredentials {
  provider: string;
  username: string;
  apiKey: string;
  senderId: string;
  configured: boolean;
  source: 'store' | 'env' | 'none';
}

export function resolveSmsCredentials(storeId: string = 'store-01'): SmsCredentials {
  try {
    const store = queryOne<any>(
      `SELECT sms_provider, sms_username, sms_api_key_encrypted, sms_sender_id, sms_active
       FROM store_subscription WHERE store_id = ?;`,
      [storeId]
    );

    if (store?.sms_active && store.sms_username && store.sms_api_key_encrypted) {
      const decryptedKey = decryptSecret(store.sms_api_key_encrypted);
      if (!isPlaceholderSecret(store.sms_username) && !isPlaceholderSecret(decryptedKey)) {
        return {
          provider: store.sms_provider || 'africastalking',
          username: store.sms_username.trim(),
          apiKey: decryptedKey.trim(),
          senderId: store.sms_sender_id?.trim() || '',
          configured: true,
          source: 'store',
        };
      }
    }
  } catch {}

  const envUser = process.env.AFRICASTALKING_USERNAME || '';
  const envKey = process.env.AFRICASTALKING_API_KEY || '';
  const envSender = process.env.AFRICASTALKING_SENDER_ID || '';

  if (!isPlaceholderSecret(envUser) && !isPlaceholderSecret(envKey)) {
    return {
      provider: 'africastalking',
      username: envUser.trim(),
      apiKey: envKey.trim(),
      senderId: envSender.trim(),
      configured: true,
      source: 'env',
    };
  }

  return {
    provider: 'africastalking',
    username: '',
    apiKey: '',
    senderId: '',
    configured: false,
    source: 'none',
  };
}

export function buildWhatsAppLink(phone: string, message: string): string {
  const digits = formatKenyanPhone(phone);
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

export async function sendSms(options: SendSmsOptions): Promise<SendSmsResult> {
  const storeId = options.storeId || 'store-01';
  const digits = formatKenyanPhone(options.to);
  const formattedPhone = digits.startsWith('+') ? digits : `+${digits}`;
  const whatsappUrl = buildWhatsAppLink(digits, options.message);
  const outboxId = `sms-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;

  const creds = resolveSmsCredentials(storeId);
  const senderId = options.from || creds.senderId;

  // Plug-and-play fallback: queue in sms_outbox & return 1-click WhatsApp link when API keys aren't configured yet
  if (!creds.configured) {
    try {
      execute(
        `INSERT INTO sms_outbox (id, store_id, recipient_phone, message, status, provider_ref)
         VALUES (?, ?, ?, ?, ?, ?);`,
        [outboxId, storeId, formattedPhone, options.message, 'queued_no_keys', null]
      );
      logAudit(
        storeId,
        'SYSTEM_SMS',
        'SMS_QUEUED_FALLBACK',
        `Queued message ${outboxId} for ${formattedPhone} (SMS API keys pending; WhatsApp fallback ready).`
      );
    } catch {}

    return {
      success: true,
      mode: 'queued_no_keys',
      outboxId,
      recipient: formattedPhone,
      status: 'Queued (Add SMS API keys to auto-dispatch, or send via WhatsApp)',
      whatsappUrl,
    };
  }

  try {
    const endpoint =
      creds.username === 'sandbox'
        ? 'https://api.sandbox.africastalking.com/version1/messaging'
        : 'https://api.africastalking.com/version1/messaging';

    const bodyParams = new URLSearchParams();
    bodyParams.append('username', creds.username);
    bodyParams.append('to', formattedPhone);
    bodyParams.append('message', options.message);
    if (senderId && senderId !== 'AGROFLOW') {
      bodyParams.append('from', senderId);
    }

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        apiKey: creds.apiKey,
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: bodyParams.toString(),
    });

    if (res.ok) {
      const data = await res.json();
      const recipientData = data.SMSMessageData?.Recipients?.[0];
      const status = recipientData?.status || 'Sent';
      const isOk = status === 'Success' || status === 'Sent';

      try {
        execute(
          `INSERT INTO sms_outbox (id, store_id, recipient_phone, message, status, provider_ref)
           VALUES (?, ?, ?, ?, ?, ?);`,
          [outboxId, storeId, formattedPhone, options.message, isOk ? 'sent' : 'failed', recipientData?.messageId || null]
        );
        logAudit(
          storeId,
          'SYSTEM_SMS',
          'SMS_DISPATCHED',
          `Sent SMS ${outboxId} to ${formattedPhone} (${status}).`
        );
      } catch {}

      return {
        success: isOk,
        mode: isOk ? 'live_sms' : 'failed',
        outboxId,
        messageId: recipientData?.messageId,
        recipient: formattedPhone,
        status,
        whatsappUrl,
      };
    }

    try {
      execute(
        `INSERT INTO sms_outbox (id, store_id, recipient_phone, message, status, provider_ref)
         VALUES (?, ?, ?, ?, ?, ?);`,
        [outboxId, storeId, formattedPhone, options.message, 'failed', `HTTP_${res.status}`]
      );
    } catch {}

    return {
      success: false,
      mode: 'failed',
      outboxId,
      recipient: formattedPhone,
      status: 'Failed',
      whatsappUrl,
      error: `Africa's Talking returned HTTP ${res.status}.`,
    };
  } catch (err: any) {
    try {
      execute(
        `INSERT INTO sms_outbox (id, store_id, recipient_phone, message, status, provider_ref)
         VALUES (?, ?, ?, ?, ?, ?);`,
        [outboxId, storeId, formattedPhone, options.message, 'failed', null]
      );
    } catch {}

    return {
      success: false,
      mode: 'failed',
      outboxId,
      recipient: formattedPhone,
      status: 'Error',
      whatsappUrl,
      error: err.message,
    };
  }
}

export async function sendReceiptSms(
  phone: string,
  farmerName: string,
  amount: number,
  ref: string,
  storeId: string = 'store-01',
  storeName: string = 'AgroFlow'
): Promise<SendSmsResult> {
  const message = `${storeName}: Hello ${farmerName}, received payment of KES ${amount.toLocaleString()} (Ref: ${ref}). Thank you for your business.`;
  return sendSms({ storeId, to: phone, message });
}

export async function sendDebtReminderSms(
  phone: string,
  farmerName: string,
  balance: number,
  storeTill: string,
  storeId: string = 'store-01',
  storeName: string = 'AgroFlow'
): Promise<SendSmsResult> {
  const payInstruction = storeTill ? ` via M-Pesa Till/Paybill ${storeTill}` : '';
  const message = `${storeName}: Hello ${farmerName}, friendly reminder that your input credit balance is KES ${balance.toLocaleString()}. Kindly settle${payInstruction}. Thank you.`;
  return sendSms({ storeId, to: phone, message });
}
