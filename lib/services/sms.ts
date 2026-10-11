import { execute } from '@/lib/db/index';

export interface SendSmsOptions {
  to: string;
  message: string;
  from?: string;
}

export interface SendSmsResult {
  success: boolean;
  messageId?: string;
  recipient: string;
  status: string;
  error?: string;
}

export async function sendSms(options: SendSmsOptions): Promise<SendSmsResult> {
  const username = process.env.AFRICASTALKING_USERNAME;
  const apiKey = process.env.AFRICASTALKING_API_KEY;
  const senderId = options.from || process.env.AFRICASTALKING_SENDER_ID;

  let formattedPhone = options.to.replace(/\s+/g, '').replace('+', '');
  if (formattedPhone.startsWith('0')) {
    formattedPhone = `+254${formattedPhone.substring(1)}`;
  } else if (!formattedPhone.startsWith('+')) {
    formattedPhone = `+${formattedPhone}`;
  }

  if (!username || !apiKey || username.trim() === '' || apiKey.trim() === '') {
    return {
      success: false,
      recipient: formattedPhone,
      status: 'NotConfigured',
      error: 'AFRICASTALKING_USERNAME or AFRICASTALKING_API_KEY not configured in environment.',
    };
  }

  try {
    const endpoint =
      username === 'sandbox'
        ? 'https://api.sandbox.africastalking.com/version1/messaging'
        : 'https://api.africastalking.com/version1/messaging';

    const bodyParams = new URLSearchParams();
    bodyParams.append('username', username);
    bodyParams.append('to', formattedPhone);
    bodyParams.append('message', options.message);
    if (senderId && senderId !== 'AGROFLOW') {
      bodyParams.append('from', senderId);
    }

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        apiKey: apiKey,
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: bodyParams.toString(),
    });

    if (res.ok) {
      const data = await res.json();
      const recipientData = data.SMSMessageData?.Recipients?.[0];
      const status = recipientData?.status || 'Sent';

      try {
        execute(
          `INSERT INTO audit_logs (username, action, details) VALUES (?, ?, ?);`,
          ['SYSTEM_SMS', 'SMS_DISPATCHED', `Sent SMS to ${formattedPhone}: ${options.message.substring(0, 50)}...`]
        );
      } catch {}

      return {
        success: status === 'Success' || status === 'Sent',
        messageId: recipientData?.messageId,
        recipient: formattedPhone,
        status,
      };
    }

    return {
      success: false,
      recipient: formattedPhone,
      status: 'Failed',
      error: 'Failed to send SMS via Africa\'s Talking gateway.',
    };
  } catch (err: any) {
    return {
      success: false,
      recipient: formattedPhone,
      status: 'Error',
      error: err.message,
    };
  }
}

export async function sendReceiptSms(phone: string, farmerName: string, amount: number, ref: string): Promise<SendSmsResult> {
  const message = `AgroFlow: Hello ${farmerName}, received payment of KES ${amount.toLocaleString()} (Ref: ${ref}). Thank you for your business.`;
  return sendSms({ to: phone, message });
}

export async function sendDebtReminderSms(
  phone: string,
  farmerName: string,
  balance: number,
  storeTill: string
): Promise<SendSmsResult> {
  const message = `AgroFlow: Hello ${farmerName}, your input credit balance is KES ${balance.toLocaleString()}. Kindly settle via Till ${storeTill}. Inquiries: call store.`;
  return sendSms({ to: phone, message });
}
