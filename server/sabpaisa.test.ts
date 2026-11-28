import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildSabpaisaCreatePaymentRequest,
  buildSabpaisaEnquiryRequest,
  computeSabpaisaHmacHex,
  computeSabpaisaWebhookHmacBase64,
  getSabpaisaCreatePaymentUrl,
  getSabpaisaEnquiryUrl,
  isSabpaisaFailure,
  isSabpaisaSuccess,
  toSabpaisaAmountPaise,
  verifySabpaisaReturnSignature,
  verifySabpaisaWebhookSignature,
} from './sabpaisa';

const TEST_CONFIG = {
  clientCode: 'GARE1',
  apiKey: 'sp_test_key_12345',
  secretKey: 'sec_test_secret_67890',
  webhookSecret: 'sec_test_secret_67890',
  env: 'test' as const,
};

test('SabPaisa PG 3.0 create payment payload converts INR to paise and computes HMAC-SHA256 checksum', () => {
  assert.deepEqual(toSabpaisaAmountPaise(550), { valid: true, paise: 55000 });
  assert.deepEqual(toSabpaisaAmountPaise(0.5), { valid: false, paise: 0 });
  assert.equal(getSabpaisaCreatePaymentUrl('test'), 'https://staging-sb-merchant-api.sabpaisa.in/api/v2/payments');
  assert.equal(getSabpaisaCreatePaymentUrl('prod'), 'https://merchant-api.sabpaisa.in/api/v2/payments');
  assert.equal(getSabpaisaEnquiryUrl('test'), 'https://staging-sb-merchant-api.sabpaisa.in/api/v2/payments/enquiry');
  assert.equal(getSabpaisaEnquiryUrl('prod'), 'https://merchant-api.sabpaisa.in/api/v2/payments/enquiry');

  const req = buildSabpaisaCreatePaymentRequest({
    payerName: 'Rahul Kumar',
    payerEmail: 'RAHUL@EXAMPLE.COM',
    payerMobile: '+91 98765 43210',
    merchantTxnId: 'ORD_1001',
    amountPaise: 55000,
    returnUrl: 'https://www.ffdigital.shop/api/payments/sabpaisa/callback',
    config: TEST_CONFIG,
    timestampSeconds: 1707840000,
  });

  assert.equal(req.headers['X-Api-Key'], 'sp_test_key_12345');
  assert.equal(req.body.merchantId, 'GARE1');
  assert.equal(req.body.amount, 55000);
  assert.equal(req.body.currency, 'INR');
  assert.equal(req.body.customerEmail, 'rahul@example.com');
  assert.equal(req.body.customerPhone, '9876543210');
  assert.equal(
    req.body.checksum,
    computeSabpaisaHmacHex('GARE1|ORD_1001|55000|INR|1707840000', TEST_CONFIG.secretKey),
  );
});

test('SabPaisa PG 3.0 status enquiry builder, returnUrl HMAC, webhook signature, and status helpers work accurately', () => {
  const enquiry = buildSabpaisaEnquiryRequest({
    merchantTxnId: 'ORD_1001',
    amountPaise: 55000,
    config: { ...TEST_CONFIG, env: 'prod' },
    timestampSeconds: 1707840010,
  });
  assert.equal(enquiry.url, 'https://merchant-api.sabpaisa.in/api/v2/payments/enquiry');
  assert.equal(enquiry.headers['X-Api-Key'], 'sp_test_key_12345');
  assert.deepEqual(enquiry.body, { clientCode: 'GARE1', merchantTxnId: 'ORD_1001' });

  // Return URL signature verification
  const returnFields: Record<string, string> = {
    transaction_id: 'SP_3129835',
    merchant_txn_id: 'ORD_1001',
    status: 'SUCCESS',
    amount: '550.00',
    paid_amount: '550.00',
    payment_mode: 'UPI',
    timestamp: '1739540000000',
  };
  const sortedMsg = Object.keys(returnFields)
    .sort()
    .map((k) => `${k}=${returnFields[k]}`)
    .join('|');
  const signature = computeSabpaisaHmacHex(sortedMsg, TEST_CONFIG.secretKey);
  assert.equal(verifySabpaisaReturnSignature({ ...returnFields, signature }, TEST_CONFIG.secretKey), true);
  assert.equal(verifySabpaisaReturnSignature({ ...returnFields, path: 'payments/sabpaisa/callback', signature }, TEST_CONFIG.secretKey), true);
  assert.equal(verifySabpaisaReturnSignature({ ...returnFields, paid_amount: '5.50', signature }, TEST_CONFIG.secretKey), false);

  // Webhook signature verification
  const nowMs = 1739540000000;
  const rawBody = JSON.stringify({
    event: 'payment.success',
    txn_id: 'TXN_1',
    merchant_txn_id: 'ORD_1001',
    status: 'SUCCESS',
    paid_amount: 550.0,
  });
  const base64Sig = computeSabpaisaWebhookHmacBase64(`${nowMs}.${rawBody}`, TEST_CONFIG.webhookSecret);
  assert.equal(
    verifySabpaisaWebhookSignature({
      signatureHeader: `${nowMs}.${base64Sig}`,
      rawBody,
      webhookSecret: TEST_CONFIG.webhookSecret,
      nowMs,
    }).valid,
    true,
  );
  // Expired timestamp rejected (replay protection)
  assert.equal(
    verifySabpaisaWebhookSignature({
      signatureHeader: `${nowMs - 10 * 60 * 1000}.${base64Sig}`,
      rawBody,
      webhookSecret: TEST_CONFIG.webhookSecret,
      nowMs,
    }).valid,
    false,
  );
  // Tampered body rejected
  assert.equal(
    verifySabpaisaWebhookSignature({
      signatureHeader: `${nowMs}.${base64Sig}`,
      rawBody: rawBody.replace('550', '5'),
      webhookSecret: TEST_CONFIG.webhookSecret,
      nowMs,
    }).valid,
    false,
  );

  assert.equal(isSabpaisaSuccess({ status: 'SUCCESS' }), true);
  assert.equal(isSabpaisaSuccess({ event: 'payment.success' }), true);
  assert.equal(isSabpaisaFailure({ status: 'FAILED' }), true);
  assert.equal(isSabpaisaFailure({ event: 'payment.expired' }), true);
  assert.equal(isSabpaisaSuccess({ status: 'PENDING' }), false);
});
