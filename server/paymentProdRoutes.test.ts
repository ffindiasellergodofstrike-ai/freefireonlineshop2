import assert from 'node:assert/strict';
import { once } from 'node:events';
import { AddressInfo } from 'node:net';
import test from 'node:test';
import { AuthServiceServer } from './auth';
import { FirebaseRtdb } from './firebaseRtdb';
import { AuditLogger } from './audit';
import { computeSabpaisaHmacHex, computeSabpaisaWebhookHmacBase64 } from './sabpaisa';

const PROD_CLIENT_CODE = 'GARE1';
const PROD_API_KEY = 'sp_prod_demo_key_123';
const PROD_SECRET_KEY = 'sec_prod_demo_secret_123';

const signReturnParams = (params: Record<string, string>, secretKey: string): string => {
  const message = Object.entries(params)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join('|');
  return computeSabpaisaHmacHex(message, secretKey);
};

test('production SabPaisa PG 3.0 initiation calls /api/v2/payments and signed notifications deliver without enquiry lookup', async (context) => {
  const prevEnv = {
    SABPAISA_CLIENT_CODE: process.env.SABPAISA_CLIENT_CODE,
    SABPAISA_API_KEY: process.env.SABPAISA_API_KEY,
    SABPAISA_SECRET_KEY: process.env.SABPAISA_SECRET_KEY,
    SABPAISA_WEBHOOK_SECRET: process.env.SABPAISA_WEBHOOK_SECRET,
    SABPAISA_ENV: process.env.SABPAISA_ENV,
    APP_URL: process.env.APP_URL,
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    RESEND_FROM_EMAIL: process.env.RESEND_FROM_EMAIL,
  };
  process.env.SABPAISA_CLIENT_CODE = PROD_CLIENT_CODE;
  process.env.SABPAISA_API_KEY = PROD_API_KEY;
  process.env.SABPAISA_SECRET_KEY = PROD_SECRET_KEY;
  delete process.env.SABPAISA_WEBHOOK_SECRET;
  process.env.SABPAISA_ENV = 'prod';
  process.env.APP_URL = 'https://store.example.test';
  process.env.RESEND_API_KEY = 're_synthetic';
  process.env.RESEND_FROM_EMAIL = 'FFDigital <orders@example.test>';

  const makeOrder = (id: string) => ({
    id, orderNumber: id, userId: 'buyer', sabpaisaClientTxnId: id,
    transactionId: id, total: 550,
    status: 'PENDING_PAYMENT', paymentStatus: 'PENDING', orderStatus: 'PENDING',
    deliveryStatus: 'PENDING', downloadStatus: 'UNAVAILABLE',
    customer: { fullName: 'Demo Buyer', email: 'buyer@example.test', phone: '9876543210', country: 'India' },
    items: [{ productId: 'demo', productTitle: 'Demo', downloadUrl: '/api/downloads/demo' }],
  });
  const orders = new Map<string, any>([
    ['prod-manual-1', makeOrder('prod-manual-1')],
    ['prod-webhook-1', makeOrder('prod-webhook-1')],
    ['prod-callback-1', makeOrder('prod-callback-1')],
    ['prod-initiate-1', {
      ...makeOrder('prod-initiate-1'),
      sabpaisaClientTxnId: undefined,
      transactionId: undefined,
      checkoutStartedAt: '2026-09-25T00:00:00.000Z',
      requestId: 'synthetic-request-1',
    }],
  ]);
  const purchases: any[] = [];
  const downloads: any[] = [];
  const gatewayRequests: string[] = [];
  let gatewayAvailable = true;
  const sentEmails: any[] = [];
  const originalFetch = globalThis.fetch;

  try {
    const { app } = await import('./app');
    context.mock.method(AuthServiceServer, 'verifyOpaqueSession', async () => ({
      userId: 'buyer', email: 'buyer@example.test', username: 'buyer',
    }));
    context.mock.method(FirebaseRtdb, 'getUserProfile', async () => ({ role: 'customer' }));
    context.mock.method(FirebaseRtdb, 'getGlobalOrder', async (id: string) => orders.get(id) || null);
    context.mock.method(FirebaseRtdb, 'saveGlobalOrder', async (order: any) => {
      orders.set(order.id, structuredClone(order));
    });
    context.mock.method(FirebaseRtdb, 'getUserPurchases', async () => purchases);
    context.mock.method(FirebaseRtdb, 'getUserDownloads', async () => downloads);
    context.mock.method(FirebaseRtdb, 'savePurchase', async (_user: string, _id: string, purchase: any) => {
      purchases.push(purchase);
    });
    context.mock.method(FirebaseRtdb, 'saveUserDownload', async (_user: string, _id: string, download: any) => {
      downloads.push(download);
    });
    context.mock.method(AuditLogger, 'log', async () => undefined);
    context.mock.method(FirebaseRtdb, 'set', async (_path: string, data: any) => data);

    globalThis.fetch = async (input: any, init?: any) => {
      const url = String(input);
      if (url.startsWith('https://api.resend.com/emails')) {
        sentEmails.push(JSON.parse(init?.body));
        return Response.json({ id: `synthetic-email-${sentEmails.length}` });
      }
      if (url === 'https://merchant-api.sabpaisa.in/api/v2/payments') {
        const headers = init?.headers || {};
        assert.equal(headers['X-Api-Key'], PROD_API_KEY);
        assert.equal(headers['X-Merchant-Id'], PROD_CLIENT_CODE);
        const body = JSON.parse(init?.body || '{}');
        assert.equal(body.merchantId, PROD_CLIENT_CODE);
        assert.equal(body.amount, 55000);
        assert.equal(body.currency, 'INR');
        assert.equal(body.customerName, 'Demo Buyer');
        assert.equal(body.customerEmail, 'buyer@example.test');
        assert.equal(body.customerPhone, '9876543210');
        assert.equal(body.returnUrl, 'https://store.example.test/api/payments/sabpaisa/callback');
        const expectedChecksum = computeSabpaisaHmacHex(
          `${PROD_CLIENT_CODE}|${body.merchantTxnId}|55000|INR|${body.timestamp}`,
          PROD_SECRET_KEY,
        );
        assert.equal(body.checksum, expectedChecksum);
        return Response.json({
          paymentId: 'pay_prod_123',
          checkoutUrl: 'https://checkout.sabpaisa.in/pay/pay_prod_123',
          clientSecret: 'synthetic_prod_session_secret',
          status: 'INITIATED',
        });
      }
      if (url === 'https://merchant-api.sabpaisa.in/api/v2/payments/enquiry') {
        gatewayRequests.push(url);
        if (!gatewayAvailable) throw new Error('Synthetic dashboard outage');
        const body = JSON.parse(init?.body || '{}');
        const merchantTxnId = body.merchantTxnId || '';
        assert.ok(merchantTxnId && orders.has(merchantTxnId));
        return Response.json({
          status: 'success',
          data: {
            paymentId: `pay_${merchantTxnId}`,
            merchantTxnId,
            amount: 55000,
            paidAmount: 550,
            currency: 'INR',
            status: 'SUCCESS',
            paymentMode: 'UPI',
          },
        });
      }
      return originalFetch(input, init);
    };

    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    context.after(() => server.close());
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    const initiate = (agreeTerms: boolean) => originalFetch(`${base}/api/payments/sabpaisa/initiate`, {
      method: 'POST', headers: { Cookie: 'sid=buyer', 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId: 'prod-initiate-1', agreeTerms }),
    });
    assert.equal((await initiate(false)).status, 400);
    const initRes = await initiate(true);
    assert.equal(initRes.status, 200);
    const initJson = await initRes.json();
    assert.equal(initJson.success, true);
    assert.equal(initJson.checkoutUrl, 'https://checkout.sabpaisa.in/pay/pay_prod_123?clientSecret=synthetic_prod_session_secret');
    assert.equal(initJson.clientSecret, undefined);
    assert.equal(initJson.paymentId, 'pay_prod_123');
    assert.equal(initJson.environment, 'prod');

    assert.equal(orders.get('prod-initiate-1').termsAccepted, true);
    assert.equal(orders.get('prod-initiate-1').paymentInitiationIp, '127.0.0.1');
    assert.equal(orders.get('prod-initiate-1').paymentProvider, 'SabPaisa');
    assert.equal(orders.get('prod-initiate-1').sabpaisaPaymentId, 'pay_prod_123');
    assert.equal(orders.get('prod-initiate-1').requestId, 'synthetic-request-1');

    const manual = await originalFetch(`${base}/api/payments/sabpaisa/reconcile/prod-manual-1`, {
      method: 'POST', headers: { Cookie: 'sid=buyer' },
    });
    assert.equal(manual.status, 200);
    assert.equal((await manual.json()).status, 'PAID');
    assert.equal(orders.get('prod-manual-1').deliveryStatus, 'DELIVERED');
    assert.equal(orders.get('prod-manual-1').emailDelivery.status, 'sent');
    gatewayAvailable = false;

    const sendSignedWebhook = (merchantTxnId: string) => {
      const rawBody = JSON.stringify({
        event: 'payment.success',
        txn_id: `SP-${merchantTxnId}`,
        merchant_txn_id: merchantTxnId,
        status: 'SUCCESS',
        request_amount: '550.00',
        paid_amount: '550.00',
        currency: 'INR',
        payment_mode: 'UPI',
        bank_txn_id: `BANK-${merchantTxnId}`,
      });
      const ts = String(Math.floor(Date.now() / 1000));
      const sig = computeSabpaisaWebhookHmacBase64(`${ts}.${rawBody}`, PROD_SECRET_KEY);
      return originalFetch(`${base}/api/payments/sabpaisa/webhook`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-SabPaisa-Signature': `${ts}.${sig}`,
        },
        body: rawBody,
      });
    };

    assert.equal((await sendSignedWebhook('prod-webhook-1')).status, 200);
    assert.equal(orders.get('prod-webhook-1').paymentStatus, 'PAID');
    assert.equal(orders.get('prod-webhook-1').deliveryStatus, 'DELIVERED');
    assert.equal(orders.get('prod-webhook-1').emailDelivery.status, 'sent');
    assert.match(orders.get('prod-webhook-1').paymentVerifiedAt, /^\d{4}-\d\d-\d\dT/);
    assert.equal(orders.get('prod-webhook-1').invoiceNumber, 'INV-prod-webhook-1');
    assert.equal(purchases.length, 2);
    assert.equal(downloads.length, 2);
    assert.equal(sentEmails.length, 2);
    assert.equal((await sendSignedWebhook('prod-webhook-1')).status, 200);
    assert.equal(gatewayRequests.length, 1);
    assert.equal(purchases.length, 2);
    assert.equal(downloads.length, 2);
    assert.equal(sentEmails.length, 2);

    gatewayAvailable = true;
    const callbackParams: Record<string, string> = {
      transaction_id: 'SP-prod-callback-1',
      merchant_txn_id: 'prod-callback-1',
      status: 'SUCCESS',
      amount: '550.00',
      paid_amount: '550.00',
      payment_mode: 'UPI',
      timestamp: String(Date.now()),
    };
    const callbackSig = signReturnParams(callbackParams, PROD_SECRET_KEY);
    const callbackQuery = new URLSearchParams({ ...callbackParams, signature: callbackSig }).toString();
    const callback = await originalFetch(`${base}/api/payments/sabpaisa/callback?${callbackQuery}`, {
      method: 'GET',
      redirect: 'manual',
    });
    assert.equal(callback.status, 303);
    assert.match(callback.headers.get('location') || '', /status=success/);
    assert.equal(orders.get('prod-callback-1').deliveryStatus, 'DELIVERED');
    assert.equal(orders.get('prod-callback-1').emailDelivery.status, 'sent');
    assert.equal(sentEmails.length, 3);
    assert.equal(sentEmails[2].to, 'buyer@example.test');
    assert.equal(sentEmails[2].attachments[0].filename, 'invoice-prod-callback-1.pdf');
    assert.equal(gatewayRequests.length, 2);
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, val] of Object.entries(prevEnv)) {
      if (val === undefined) delete process.env[key];
      else process.env[key] = val;
    }
  }
});
