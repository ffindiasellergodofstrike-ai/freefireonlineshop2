import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildSabpaisaRequestPayload,
  buildSabpaisaStatusEnquiryPayload,
  decryptSabpaisaPayload,
  encryptSabpaisaPayload,
  formatSabpaisaAmount,
  getSabpaisaEnquiryUrl,
  getSabpaisaInitUrl,
  isSabpaisaFailure,
  isSabpaisaSuccess,
  parseSabpaisaResponse,
  sanitizePhoneNumber,
  type SabpaisaConfig,
} from './sabpaisa';

const sampleConfig: SabpaisaConfig = {
  clientCode: 'DJ020',
  transUserName: 'demo_user',
  transUserPassword: 'demo_password',
  authKey: '0123456789ABCDEF', // 16-byte AES-128 key
  authIV: 'FEDCBA9876543210',  // 16-byte IV
  env: 'test',
};

test('SabPaisa AES-CBC encryption and decryption roundtrip supports base64, space-mangled base64, and hex', () => {
  const plain = 'payerName=Rahul&clientTxnId=TXN123&amount=550.00&statusCode=0000&status=SUCCESS';
  const encryptedB64 = encryptSabpaisaPayload(plain, sampleConfig.authKey, sampleConfig.authIV, 'base64');
  assert.equal(decryptSabpaisaPayload(encryptedB64, sampleConfig.authKey, sampleConfig.authIV), plain);
  assert.equal(decryptSabpaisaPayload(encryptedB64.replace(/\+/g, ' '), sampleConfig.authKey, sampleConfig.authIV), plain);

  const encryptedHex = encryptSabpaisaPayload(plain, sampleConfig.authKey, sampleConfig.authIV, 'hex');
  assert.equal(decryptSabpaisaPayload(encryptedHex, sampleConfig.authKey, sampleConfig.authIV), plain);
});

test('SabPaisa AES-256-CBC key auto-detection works cleanly', () => {
  const key256 = '0123456789ABCDEF0123456789ABCDEF';
  const encrypted = encryptSabpaisaPayload('statusCode=0000&amount=999.00', key256, sampleConfig.authIV);
  assert.equal(decryptSabpaisaPayload(encrypted, key256, sampleConfig.authIV), 'statusCode=0000&amount=999.00');
});

test('SabPaisa checkout initiation payload packs required fields and selects environment URLs', () => {
  const built = buildSabpaisaRequestPayload({
    payerName: 'Rahul Kumar',
    payerEmail: 'RAHUL@EXAMPLE.COM',
    payerMobile: '+91 98765 43210',
    clientTxnId: 'LN_12345',
    amount: '550.00',
    callbackUrl: 'https://www.ffdigital.shop/api/payments/sabpaisa/callback',
    config: sampleConfig,
    transDate: '2026-10-01 12:00:00',
  });

  assert.equal(built.gatewayUrl, 'https://stage-securepay.sabpaisa.in/SabPaisa/sabPaisaInit?v=1');
  assert.equal(built.clientCode, 'DJ020');
  const decrypted = decryptSabpaisaPayload(built.encData, sampleConfig.authKey, sampleConfig.authIV);
  assert.ok(decrypted.includes('payerEmail=rahul@example.com'));
  assert.ok(decrypted.includes('payerMobile=9876543210'));
  assert.ok(decrypted.includes('clientTxnId=LN_12345'));
  assert.ok(decrypted.includes('amount=550.00'));
  assert.ok(decrypted.includes('callbackUrl=https://www.ffdigital.shop/api/payments/sabpaisa/callback'));

  assert.equal(getSabpaisaInitUrl('prod'), 'https://securepay.sabpaisa.in/SabPaisa/sabPaisaInit?v=1');
  assert.equal(getSabpaisaEnquiryUrl('test'), 'https://stage-txnenquiry.sabpaisa.in/SPTxtnEnquiry/getTxnStatusByClientxnId');
  assert.equal(getSabpaisaEnquiryUrl('prod'), 'https://txnenquiry.sabpaisa.in/SPTxtnEnquiry/getTxnStatusByClientxnId');
});

test('SabPaisa status enquiry builder, response parser, and status helpers behave accurately', () => {
  const enquiry = buildSabpaisaStatusEnquiryPayload({ clientTxnId: 'LN_12345', config: sampleConfig });
  assert.equal(enquiry.clientCode, 'DJ020');
  const decryptedEnquiry = decryptSabpaisaPayload(enquiry.statusTransEncData, sampleConfig.authKey, sampleConfig.authIV);
  assert.equal(decryptedEnquiry, 'clientCode=DJ020&clientTxnId=LN_12345');

  const successParams = parseSabpaisaResponse(
    'payerName=Rahul&clientTxnId=LN_12345&clientCode=DJ020&amount=550.00&paidAmount=550.00&status=SUCCESS&statusCode=0000&sabpaisaTxnId=SP999'
  );
  assert.equal(successParams.sabpaisaTxnId, 'SP999');
  assert.equal(isSabpaisaSuccess(successParams), true);
  assert.equal(isSabpaisaFailure(successParams), false);

  const failedParams = parseSabpaisaResponse(
    'clientTxnId=LN_12345&clientCode=DJ020&amount=550.00&status=FAILED&statusCode=0300'
  );
  assert.equal(isSabpaisaSuccess(failedParams), false);
  assert.equal(isSabpaisaFailure(failedParams), true);

  assert.equal(sanitizePhoneNumber('+91-9876543210'), '9876543210');
  assert.deepEqual(formatSabpaisaAmount(550), { valid: true, formatted: '550.00' });
  assert.deepEqual(formatSabpaisaAmount(-10), { valid: false, formatted: '0.00' });
});
