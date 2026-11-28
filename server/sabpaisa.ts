import crypto from 'crypto';

export type SabpaisaEnv = 'test' | 'prod';

export interface SabpaisaConfig {
  clientCode: string;
  transUserName: string;
  transUserPassword: string;
  authKey: string;
  authIV: string;
  env: SabpaisaEnv;
}

export interface SabpaisaResponseParams {
  payerName?: string;
  payerEmail?: string;
  payerMobile?: string;
  clientTxnId?: string;
  payerAddress?: string;
  amount?: string;
  paidAmount?: string;
  clientCode?: string;
  paymentMode?: string;
  bankName?: string;
  amountType?: string;
  status?: string;
  statusCode?: string;
  challanNumber?: string;
  sabpaisaTxnId?: string;
  sabpaisaMessage?: string;
  bankMessage?: string;
  bankErrorCode?: string;
  sabpaisaErrorCode?: string;
  bankTxnId?: string;
  transDate?: string;
  [key: string]: string | undefined;
}

export const getSabpaisaConfigFromEnv = (): SabpaisaConfig => {
  const clientCode = (process.env.SABPAISA_CLIENT_CODE || '').trim();
  const transUserName = (process.env.SABPAISA_TRANS_USERNAME || '').trim();
  const transUserPassword = (process.env.SABPAISA_TRANS_PASSWORD || process.env.SABPAISA_PASSWORD || '').trim();
  const authKey = (process.env.SABPAISA_AUTH_KEY || '').trim();
  const authIV = (process.env.SABPAISA_AUTH_IV || '').trim();
  const rawEnv = (process.env.SABPAISA_ENV || 'test').trim().toLowerCase();
  const env: SabpaisaEnv = rawEnv.startsWith('prod') || rawEnv === 'live' ? 'prod' : 'test';

  return {
    clientCode,
    transUserName,
    transUserPassword,
    authKey,
    authIV,
    env,
  };
};

export const isSabpaisaConfigured = (cfg: SabpaisaConfig = getSabpaisaConfigFromEnv()): boolean => {
  return Boolean(
    cfg.clientCode &&
    cfg.transUserName &&
    cfg.transUserPassword &&
    cfg.authKey &&
    cfg.authIV
  );
};

export const getSabpaisaInitUrl = (env: SabpaisaEnv): string => {
  return env === 'prod'
    ? 'https://securepay.sabpaisa.in/SabPaisa/sabPaisaInit?v=1'
    : 'https://stage-securepay.sabpaisa.in/SabPaisa/sabPaisaInit?v=1';
};

export const getSabpaisaEnquiryUrl = (env: SabpaisaEnv): string => {
  return env === 'prod'
    ? 'https://txnenquiry.sabpaisa.in/SPTxtnEnquiry/getTxnStatusByClientxnId'
    : 'https://stage-txnenquiry.sabpaisa.in/SPTxtnEnquiry/getTxnStatusByClientxnId';
};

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

export const formatSabpaisaAmount = (rawAmount: number | string): { valid: boolean; formatted: string } => {
  const numeric = Number(rawAmount);
  if (!Number.isFinite(numeric) || numeric <= 0) {
    return { valid: false, formatted: '0.00' };
  }
  return { valid: true, formatted: numeric.toFixed(2) };
};

export const formatSabpaisaTransDate = (date = new Date()): string => {
  const pad = (n: number) => String(n).padStart(2, '0');
  const istMs = date.getTime() + 5.5 * 60 * 60 * 1000;
  const ist = new Date(istMs);
  return `${ist.getUTCFullYear()}-${pad(ist.getUTCMonth() + 1)}-${pad(ist.getUTCDate())} ${pad(ist.getUTCHours())}:${pad(ist.getUTCMinutes())}:${pad(ist.getUTCSeconds())}`;
};

export const getSabpaisaCipherSpec = (authKey: string, authIV: string): {
  algorithm: 'aes-128-cbc' | 'aes-192-cbc' | 'aes-256-cbc';
  keyBuffer: Buffer;
  ivBuffer: Buffer;
} => {
  const keyBuffer = Buffer.from(authKey, 'utf8');
  const ivBuffer = Buffer.from(authIV, 'utf8');
  if (ivBuffer.length !== 16) {
    throw new Error('SABPAISA_AUTH_IV must be exactly 16 bytes.');
  }
  if (keyBuffer.length === 16) {
    return { algorithm: 'aes-128-cbc', keyBuffer, ivBuffer };
  }
  if (keyBuffer.length === 24) {
    return { algorithm: 'aes-192-cbc', keyBuffer, ivBuffer };
  }
  if (keyBuffer.length === 32) {
    return { algorithm: 'aes-256-cbc', keyBuffer, ivBuffer };
  }
  throw new Error('SABPAISA_AUTH_KEY must be 16, 24, or 32 bytes.');
};

export const encryptSabpaisaPayload = (
  plainText: string,
  authKey: string,
  authIV: string,
  outputEncoding: 'base64' | 'hex' = 'base64',
): string => {
  const { algorithm, keyBuffer, ivBuffer } = getSabpaisaCipherSpec(authKey, authIV);
  const cipher = crypto.createCipheriv(algorithm, keyBuffer, ivBuffer);
  let encrypted = cipher.update(plainText, 'utf8', outputEncoding);
  encrypted += cipher.final(outputEncoding);
  return encrypted;
};

export const decryptSabpaisaPayload = (
  encryptedText: string,
  authKey: string,
  authIV: string,
): string => {
  const trimmed = String(encryptedText || '').trim();
  if (!trimmed) {
    throw new Error('Encrypted payload is empty.');
  }
  const { algorithm, keyBuffer, ivBuffer } = getSabpaisaCipherSpec(authKey, authIV);

  const tryDecrypt = (input: string, encoding: 'base64' | 'hex'): string => {
    const decipher = crypto.createDecipheriv(algorithm, keyBuffer, ivBuffer);
    let decrypted = decipher.update(input, encoding, 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  };

  // Callbacks arriving via URL-encoded POST or query string sometimes convert '+' into spaces.
  const normalizedBase64 = trimmed.replace(/ /g, '+');
  try {
    return tryDecrypt(normalizedBase64, 'base64');
  } catch (base64Err) {
    if (/^[0-9a-fA-F]+$/.test(trimmed) && trimmed.length >= 32 && trimmed.length % 32 === 0) {
      return tryDecrypt(trimmed, 'hex');
    }
    throw base64Err;
  }
};

export const buildSabpaisaRequestPayload = (params: {
  payerName: string;
  payerEmail: string;
  payerMobile: string;
  clientTxnId: string;
  amount: string;
  callbackUrl: string;
  config: SabpaisaConfig;
  channelId?: string;
  transDate?: string;
}): {
  gatewayUrl: string;
  clientCode: string;
  encData: string;
  plainText: string;
} => {
  const {
    payerName,
    payerEmail,
    payerMobile,
    clientTxnId,
    amount,
    callbackUrl,
    config,
    channelId = 'W',
    transDate = formatSabpaisaTransDate(),
  } = params;

  const spFields = [
    `payerName=${sanitizeFieldText(payerName, 60, 'Customer')}`,
    `payerEmail=${String(payerEmail || '').trim().toLowerCase()}`,
    `payerMobile=${sanitizePhoneNumber(payerMobile)}`,
    `clientTxnId=${String(clientTxnId || '').trim()}`,
    `amount=${String(amount || '').trim()}`,
    `clientCode=${config.clientCode}`,
    `transUserName=${config.transUserName}`,
    `transUserPassword=${config.transUserPassword}`,
    `callbackUrl=${callbackUrl}`,
    `channelId=${channelId}`,
    `transDate=${transDate}`,
  ];

  const plainText = spFields.join('&');
  const encData = encryptSabpaisaPayload(plainText, config.authKey, config.authIV, 'base64');

  return {
    gatewayUrl: getSabpaisaInitUrl(config.env),
    clientCode: config.clientCode,
    encData,
    plainText,
  };
};

export const buildSabpaisaStatusEnquiryPayload = (params: {
  clientTxnId: string;
  config: SabpaisaConfig;
}): {
  enquiryUrl: string;
  clientCode: string;
  statusTransEncData: string;
} => {
  const { clientTxnId, config } = params;
  const plainText = `clientCode=${config.clientCode}&clientTxnId=${String(clientTxnId || '').trim()}`;
  const statusTransEncData = encryptSabpaisaPayload(plainText, config.authKey, config.authIV, 'base64');
  return {
    enquiryUrl: getSabpaisaEnquiryUrl(config.env),
    clientCode: config.clientCode,
    statusTransEncData,
  };
};

export const parseSabpaisaResponse = (decryptedText: string): SabpaisaResponseParams => {
  const parsed: SabpaisaResponseParams = {};
  const pairs = String(decryptedText || '').split('&');
  for (const pair of pairs) {
    if (!pair) continue;
    const eqIdx = pair.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = pair.slice(0, eqIdx).trim();
    const rawValue = pair.slice(eqIdx + 1);
    let value = rawValue;
    try {
      value = decodeURIComponent(rawValue.replace(/\+/g, ' '));
    } catch {
      value = rawValue;
    }
    parsed[key] = value.trim();
  }
  return parsed;
};

export const isSabpaisaSuccess = (params: SabpaisaResponseParams | null | undefined): boolean => {
  if (!params) return false;
  const code = String(params.statusCode || '').trim();
  const statusText = String(params.status || '').trim().toUpperCase();
  return code === '0000' || statusText === 'SUCCESS';
};

export const isSabpaisaFailure = (params: SabpaisaResponseParams | null | undefined): boolean => {
  if (!params) return false;
  const code = String(params.statusCode || '').trim();
  const statusText = String(params.status || '').trim().toUpperCase();
  return (
    code === '0300' ||
    code === '0200' ||
    ['FAILED', 'FAILURE', 'ABORTED', 'CANCELLED', 'USER_CANCELLED', 'TIMEOUT'].includes(statusText)
  );
};
