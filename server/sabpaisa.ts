import crypto from 'crypto';

export type SabpaisaEnv = 'test' | 'prod';

export interface SabpaisaConfig {
  clientCode: string; // merchantId / clientCode e.g. GARE1
  apiKey: string;     // sp_... sent as X-Api-Key
  secretKey: string;  // sec_... used for HMAC-SHA256 checksum & signature verification
  webhookSecret: string; // optional dedicated webhook secret, falls back to secretKey
  env: SabpaisaEnv;
}

export interface SabpaisaPaymentRecord {
  merchantTxnId?: string;
  paymentId?: string;
  txnId?: string;
  bankTxnId?: string;
  status?: string;
  statusCode?: string;
  event?: string;
  amountValue?: number | string;
  amountUnit?: 'paise' | 'rupees';
  paymentMode?: string;
}

export const getSabpaisaConfigFromEnv = (): SabpaisaConfig => {
  const clientCode = (process.env.SABPAISA_CLIENT_CODE || '').trim();
  const apiKey = (process.env.SABPAISA_API_KEY || '').trim();
  const secretKey = (process.env.SABPAISA_SECRET_KEY || '').trim();
  const webhookSecret = (process.env.SABPAISA_WEBHOOK_SECRET || secretKey).trim();
  const rawEnv = (process.env.SABPAISA_ENV || 'test').trim().toLowerCase();
  const env: SabpaisaEnv = rawEnv.startsWith('prod') || rawEnv === 'live' ? 'prod' : 'test';

  return {
    clientCode,
    apiKey,
    secretKey,
    webhookSecret,
    env,
  };
};

export const isSabpaisaConfigured = (cfg: SabpaisaConfig = getSabpaisaConfigFromEnv()): boolean => {
  return Boolean(cfg.clientCode && cfg.apiKey && cfg.secretKey);
};

export const getSabpaisaBaseApiUrl = (env: SabpaisaEnv): string => {
  return env === 'prod'
    ? 'https://merchant-api.sabpaisa.in'
    : 'https://staging-sb-merchant-api.sabpaisa.in';
};

export const getSabpaisaCreatePaymentUrl = (env: SabpaisaEnv): string =>
  `${getSabpaisaBaseApiUrl(env)}/api/v2/payments`;

export const getSabpaisaEnquiryUrl = (env: SabpaisaEnv): string =>
  `${getSabpaisaBaseApiUrl(env)}/api/v2/payments/enquiry`;

export const sanitizePhoneNumber = (rawPhone: string): string => {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (digits.length === 10) return digits;
  if (digits.length > 10) return digits.slice(-10);
  return '';
};

export const sanitizeFieldText = (text: string, maxLen = 50, fallback = 'Customer'): string => {
  const cleaned = String(text || '')
    .replace(/[<>{}\[\]'"\\|&$=;]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return fallback;
  return cleaned.slice(0, maxLen);
};

export const toSabpaisaAmountPaise = (rawAmount: number | string): { valid: boolean; paise: number } => {
  const numeric = Number(rawAmount);
  if (!Number.isFinite(numeric)) {
    return { valid: false, paise: 0 };
  }
  const paise = Math.round(numeric * 100);
  if (paise < 100 || paise > 100_000_000) {
    return { valid: false, paise: 0 };
  }
  return { valid: true, paise };
};

export const computeSabpaisaHmacHex = (message: string, secretKey: string): string => {
  return crypto.createHmac('sha256', secretKey).update(message, 'utf8').digest('hex').toLowerCase();
};

export const computeSabpaisaWebhookHmacBase64 = (message: string, secret: string): string => {
  return crypto.createHmac('sha256', secret).update(message, 'utf8').digest('base64');
};

export const buildSabpaisaCreatePaymentRequest = (params: {
  payerName: string;
  payerEmail: string;
  payerMobile: string;
  merchantTxnId: string;
  amountPaise: number;
  returnUrl: string;
  config: SabpaisaConfig;
  timestampSeconds?: number;
}): {
  url: string;
  headers: Record<string, string>;
  body: {
    merchantId: string;
    merchantTxnId: string;
    amount: number;
    currency: 'INR';
    customerName: string;
    customerEmail: string;
    customerPhone: string;
    returnUrl: string;
    timestamp: number;
    checksum: string;
  };
} => {
  const timestamp = params.timestampSeconds ?? Math.floor(Date.now() / 1000);
  const merchantTxnId = String(params.merchantTxnId || '').trim();
  const checksumInput = `${params.config.clientCode}|${merchantTxnId}|${params.amountPaise}|INR|${timestamp}`;
  const checksum = computeSabpaisaHmacHex(checksumInput, params.config.secretKey);

  return {
    url: getSabpaisaCreatePaymentUrl(params.config.env),
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      'X-Api-Key': params.config.apiKey,
      'X-Merchant-Id': params.config.clientCode,
    },
    body: {
      merchantId: params.config.clientCode,
      merchantTxnId,
      amount: params.amountPaise,
      currency: 'INR',
      customerName: sanitizeFieldText(params.payerName, 60, 'Customer'),
      customerEmail: String(params.payerEmail || '').trim().toLowerCase(),
      customerPhone: sanitizePhoneNumber(params.payerMobile),
      returnUrl: params.returnUrl,
      timestamp,
      checksum,
    },
  };
};

export const buildSabpaisaEnquiryRequest = (params: {
  merchantTxnId: string;
  config: SabpaisaConfig;
  amountPaise?: number;
  timestampSeconds?: number;
}): {
  url: string;
  headers: Record<string, string>;
  body: {
    merchantId: string;
    merchantTxnId: string;
    timestamp: number;
    checksum: string;
  };
} => {
  const timestamp = params.timestampSeconds ?? Math.floor(Date.now() / 1000);
  const merchantTxnId = String(params.merchantTxnId || '').trim();
  const checksumInput = typeof params.amountPaise === 'number' && params.amountPaise > 0
    ? `${params.config.clientCode}|${merchantTxnId}|${params.amountPaise}|INR|${timestamp}`
    : `${params.config.clientCode}|${merchantTxnId}|${timestamp}`;
  const checksum = computeSabpaisaHmacHex(checksumInput, params.config.secretKey);

  return {
    url: getSabpaisaEnquiryUrl(params.config.env),
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      'X-Api-Key': params.config.apiKey,
      'X-Merchant-Id': params.config.clientCode,
    },
    body: {
      merchantId: params.config.clientCode,
      merchantTxnId,
      timestamp,
      checksum,
    },
  };
};

export const timingSafeStringEqual = (a: string, b: string): boolean => {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
};

export const verifySabpaisaReturnSignature = (
  queryParams: Record<string, unknown>,
  secretKey: string,
): boolean => {
  const receivedSig = String(queryParams.signature || '').trim().toLowerCase();
  if (!receivedSig || !secretKey) return false;

  const entries = Object.entries(queryParams)
    .filter(([key, value]) => key !== 'signature' && value !== undefined && value !== null && typeof value !== 'object')
    .map(([key, value]) => [key, String(value)] as [string, string])
    .sort(([a], [b]) => a.localeCompare(b));

  if (entries.length === 0) return false;

  const message = entries.map(([k, v]) => `${k}=${v}`).join('|');
  const expectedSig = computeSabpaisaHmacHex(message, secretKey);
  return timingSafeStringEqual(expectedSig, receivedSig);
};

export const verifySabpaisaWebhookSignature = (params: {
  signatureHeader: string | undefined;
  rawBody: string;
  webhookSecret: string;
  nowMs?: number;
  maxSkewMs?: number;
}): { valid: boolean; reason?: string } => {
  const header = String(params.signatureHeader || '').trim();
  if (!header || !params.webhookSecret) {
    return { valid: false, reason: 'Missing signature header or secret.' };
  }

  const dotIdx = header.indexOf('.');
  if (dotIdx <= 0 || dotIdx === header.length - 1) {
    return { valid: false, reason: 'Malformed signature header.' };
  }

  const timestampStr = header.slice(0, dotIdx).trim();
  const receivedSig = header.slice(dotIdx + 1).trim();
  const parsedTs = Number(timestampStr);
  if (!Number.isFinite(parsedTs) || parsedTs <= 0) {
    return { valid: false, reason: 'Invalid signature timestamp.' };
  }

  const tsMs = parsedTs < 1_000_000_000_000 ? parsedTs * 1000 : parsedTs;
  const nowMs = params.nowMs ?? Date.now();
  const maxSkewMs = params.maxSkewMs ?? 5 * 60 * 1000;
  if (Math.abs(nowMs - tsMs) > maxSkewMs) {
    return { valid: false, reason: 'Webhook signature timestamp expired.' };
  }

  const toSign = `${timestampStr}.${params.rawBody}`;
  const expectedBase64 = computeSabpaisaWebhookHmacBase64(toSign, params.webhookSecret);
  if (timingSafeStringEqual(expectedBase64, receivedSig)) {
    return { valid: true };
  }

  // Fallback check if SabPaisa sends hex in a specific environment
  const expectedHex = computeSabpaisaHmacHex(toSign, params.webhookSecret);
  if (timingSafeStringEqual(expectedHex, receivedSig.toLowerCase())) {
    return { valid: true };
  }

  return { valid: false, reason: 'Signature mismatch.' };
};

export const isSabpaisaSuccess = (record: SabpaisaPaymentRecord | null | undefined): boolean => {
  if (!record) return false;
  const statusText = String(record.status || '').trim().toUpperCase();
  const eventText = String(record.event || '').trim().toLowerCase();
  const code = String(record.statusCode || '').trim();
  return statusText === 'SUCCESS' || eventText === 'payment.success' || code === '0000';
};

export const isSabpaisaFailure = (record: SabpaisaPaymentRecord | null | undefined): boolean => {
  if (!record) return false;
  const statusText = String(record.status || '').trim().toUpperCase();
  const eventText = String(record.event || '').trim().toLowerCase();
  const code = String(record.statusCode || '').trim();
  return (
    ['FAILED', 'FAILURE', 'EXPIRED', 'TIMEOUT', 'ABORTED', 'CANCELLED', 'USER_CANCELLED'].includes(statusText) ||
    ['payment.failed', 'payment.expired', 'payment.timeout', 'payment.cancelled'].includes(eventText) ||
    code === '0300' ||
    code === '0200'
  );
};
