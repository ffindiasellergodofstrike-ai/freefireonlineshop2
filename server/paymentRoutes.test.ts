import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { AddressInfo } from 'node:net';
import test from 'node:test';
import { once } from 'node:events';
import { Readable } from 'node:stream';
import { AuthServiceServer } from './auth';
import { FirebaseRtdb } from './firebaseRtdb';
import { AuditLogger } from './audit';
import { SecureFileManager } from './secureFiles';
import { computeSabpaisaHmacHex, computeSabpaisaWebhookHmacBase64 } from './sabpaisa';

const TEST_CLIENT_CODE = 'GARE1';
const TEST_API_KEY = 'sp_test_demo_key_123';
const TEST_SECRET_KEY = 'sec_test_demo_secret_123';

const signReturnParams = (params: Record<string, string>, secretKey: string): string => {
  const message = Object.entries(params)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join('|');
  return computeSabpaisaHmacHex(message, secretKey);
};

test('HTTP SabPaisa PG 3.0 payment flow denies unpaid downloads and unverified payments, then revokes access', async (context) => {
  const prevEnv = {
    SABPAISA_CLIENT_CODE: process.env.SABPAISA_CLIENT_CODE,
    SABPAISA_API_KEY: process.env.SABPAISA_API_KEY,
    SABPAISA_SECRET_KEY: process.env.SABPAISA_SECRET_KEY,
    SABPAISA_WEBHOOK_SECRET: process.env.SABPAISA_WEBHOOK_SECRET,
    SABPAISA_ENV: process.env.SABPAISA_ENV,
  };
  process.env.SABPAISA_CLIENT_CODE = TEST_CLIENT_CODE;
  process.env.SABPAISA_API_KEY = TEST_API_KEY;
  process.env.SABPAISA_SECRET_KEY = TEST_SECRET_KEY;
  delete process.env.SABPAISA_WEBHOOK_SECRET;
  process.env.SABPAISA_ENV = 'test';

  const originalFetch = globalThis.fetch;
  const order: any = {
    id: 'synthetic-order-1', orderNumber: 'synthetic-order-1', userId: 'buyer',
    transactionId: 'synthetic-gateway-txn-1', sabpaisaClientTxnId: 'synthetic-gateway-txn-1',
    status: 'PENDING_PAYMENT', orderStatus: 'PENDING', paymentStatus: 'PENDING',
    deliveryStatus: 'PENDING', downloadStatus: 'UNAVAILABLE', total: 550,
    customer: { fullName: 'Demo Buyer', email: 'demo@example.test', phone: '9999999999', country: 'India' },
    items: [{ productId: 'linknest-pro', productTitle: 'Demo Product', downloadUrl: '/api/downloads/linknest-pro' }],
  };
  let storedOrder: any = structuredClone(order);
  const purchases: any[] = [{
    purchaseId: 'pur_synthetic-order-1_linknest-pro', userId: 'buyer',
    orderId: order.id, productId: 'linknest-pro', accessStatus: 'active',
    downloadCount: 2, downloadLimit: 10,
  }];
  const storedTokens = new Map<string, any>();
  const invoiceToken = 'S'.repeat(43);
  const invoiceTokenHash = crypto.createHash('sha256').update(invoiceToken).digest('hex');
  storedTokens.set(`invoiceDownloadTokens/${invoiceTokenHash}`, {
    userId: 'buyer', orderId: order.id, expiresAt: Date.now() + 60000,
    downloadCount: 0, downloadLimit: 10,
  });
  const savedDownloads: any[] = [];
  const profileUpdates: any[] = [];
  let gatewayPayment: Record<string, any> = {
    paymentId: 'pay_demo_1',
    merchantTxnId: order.sabpaisaClientTxnId,
    amount: 55000,
    paidAmount: 550,
    currency: 'INR',
    status: 'PENDING',
  };
  let gatewayAvailable = true;
  const gatewayRequests: string[] = [];

  try {
    const { app } = await import('./app');
    context.mock.method(AuthServiceServer, 'verifyOpaqueSession', async (sid: string) => ({
      userId: sid, email: `${sid}@example.test`, username: sid,
    }));
    context.mock.method(FirebaseRtdb, 'getGlobalOrder', async (orderId: string) =>
      orderId === order.id || orderId === storedOrder.sabpaisaClientTxnId ? storedOrder : null);
    context.mock.method(FirebaseRtdb, 'getUserPurchases', async (userId: string) =>
      userId === 'buyer' ? purchases : []);
    context.mock.method(FirebaseRtdb, 'getUserDownloads', async () => savedDownloads);
    context.mock.method(FirebaseRtdb, 'getUserProfile', async (userId: string) =>
      ({ role: userId === 'admin' ? 'admin' : 'customer', email: `${userId}@example.test` }));
    context.mock.method(FirebaseRtdb, 'updateUserProfile', async (_userId: string, update: any) => {
      profileUpdates.push(update);
      return update;
    });
    context.mock.method(FirebaseRtdb, 'saveGlobalOrder', async (updated: any) => {
      storedOrder = structuredClone(updated);
    });
    context.mock.method(FirebaseRtdb, 'savePurchase', async (_userId: string, _id: string, updated: any) => {
      const index = purchases.findIndex((candidate) => candidate.purchaseId === updated.purchaseId);
      if (index < 0) purchases.push(updated);
      else purchases[index] = updated;
    });
    context.mock.method(FirebaseRtdb, 'saveUserDownload', async (_userId: string, _id: string, data: any) => {
      savedDownloads.push(data);
    });
    context.mock.method(FirebaseRtdb, 'set', async (path: string, data: any) => {
      storedTokens.set(path, structuredClone(data));
      return data;
    });
    context.mock.method(FirebaseRtdb, 'get', async (path: string) => storedTokens.get(path) || null);
    context.mock.method(AuditLogger, 'log', async () => undefined);
    context.mock.method(SecureFileManager, 'openProductFile', async () => ({
      stream: Readable.from([Buffer.from([0x50, 0x4b, 0x03, 0x04])]),
      contentLength: 4,
    }));

    globalThis.fetch = async (input: any, init?: any) => {
      const url = String(input);
      if (url === 'https://staging-sb-merchant-api.sabpaisa.in/api/v2/payments/enquiry') {
        gatewayRequests.push(url);
        const headers = init?.headers || {};
        assert.equal(headers['X-Api-Key'], TEST_API_KEY);
        assert.equal(headers['X-Merchant-Id'], TEST_CLIENT_CODE);
        const body = JSON.parse(init?.body || '{}');
        assert.equal(body.clientCode, TEST_CLIENT_CODE);
        if (!gatewayAvailable) throw new Error('Synthetic gateway outage');
        return Response.json({
          status: 'success',
          data: gatewayPayment,
        });
      }
      return originalFetch(input, init);
    };

    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    context.after(() => server.close());
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const request = (path: string, sid = 'buyer', body?: object) => originalFetch(`${baseUrl}${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { Cookie: `sid=${sid}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });

    const callback = (status: string, overrides: Record<string, string> = {}) => {
      const params: Record<string, string> = {
        transaction_id: 'SP-TXN-12345',
        merchant_txn_id: order.sabpaisaClientTxnId,
        status,
        amount: '550.00',
        paid_amount: '550.00',
        payment_mode: 'UPI',
        timestamp: String(Date.now()),
        ...overrides,
      };
      const signature = overrides.signature ?? signReturnParams(params, TEST_SECRET_KEY);
      const query = new URLSearchParams({ ...params, signature }).toString();
      return originalFetch(`${baseUrl}/api/payments/sabpaisa/callback?${query}`, {
        method: 'GET',
        headers: { Origin: 'https://attacker.example' },
        redirect: 'manual',
      });
    };

    const webhook = (
      event: string,
      status: string,
      overrides: Record<string, unknown> = {},
      rawSignatureOverride?: string,
    ) => {
      const payload = {
        event,
        txn_id: 'SP-TXN-12345',
        merchant_txn_id: order.sabpaisaClientTxnId,
        status,
        request_amount: '550.00',
        paid_amount: '550.00',
        currency: 'INR',
        payment_mode: 'UPI',
        bank_txn_id: 'BANK-999',
        ...overrides,
      };
      const rawBody = JSON.stringify(payload);
      const ts = String(Math.floor(Date.now() / 1000));
      const sig = computeSabpaisaWebhookHmacBase64(`${ts}.${rawBody}`, TEST_SECRET_KEY);
      return originalFetch(`${baseUrl}/api/payments/sabpaisa/webhook`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-SabPaisa-Signature': rawSignatureOverride ?? `${ts}.${sig}`,
          Origin: 'https://attacker.example',
        },
        body: rawBody,
      });
    };

    assert.equal((await request(`/api/orders/${order.id}`, 'stranger')).status, 404);
    assert.equal((await request(`/api/orders/${order.id}/invoice`)).status, 403);
    assert.equal((await request(`/api/orders/${order.id}/invoice`, 'stranger')).status, 404);
    assert.equal((await request('/api/newsletter/subscribe', 'buyer', { email: 'invalid' })).status, 400);
    assert.equal((await request('/api/newsletter/subscribe', 'buyer', { email: 'buyer@example.test' })).status, 200);
    assert.ok([...storedTokens.keys()].some((key) => key.startsWith('newsletterSubscribers/')));
    const updateProfile = (body: object) => originalFetch(`${baseUrl}/api/user/profile`, {
      method: 'PUT', headers: { Cookie: 'sid=buyer', 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    assert.equal((await updateProfile({ role: 'admin' })).status, 400);
    assert.equal(profileUpdates.length, 0);
    assert.equal((await updateProfile({ name: 'Buyer Name', company: 'Studio', country: 'India' })).status, 200);
    assert.equal(profileUpdates[0].company, 'Studio');
    assert.equal((await request('/api/orders/create', 'buyer', {
      items: [{ productId: 'linknest-pro' }], customer: { email: 'other@example.test' },
    })).status, 400);
    assert.equal((await request('/api/downloads/stream?token=../orders/synthetic-order-1')).status, 400);
    assert.equal((await request('/api/downloads/linknest-pro/token', 'buyer', {})).status, 403);
    assert.equal((await request(`/api/invoices/email?token=${invoiceToken}`)).status, 403);
    assert.equal((await request('/api/payments/sabpaisa/initiate', 'buyer', {
      orderId: order.id, agreeTerms: true,
    })).status, 409);

    const reconcile = () => request(`/api/payments/sabpaisa/reconcile/${order.id}`, 'buyer', {});
    const pending = await (await reconcile()).json();
    assert.equal(pending.status, 'PENDING');
    assert.equal(storedOrder.paymentStatus, 'PENDING');
    gatewayAvailable = false;
    assert.equal((await (await reconcile()).json()).status, 'PENDING');
    assert.equal(storedOrder.paymentStatus, 'PENDING');
    gatewayAvailable = true;

    // Invalid webhook signature & tampered webhook amount must be rejected
    assert.equal((await webhook('payment.success', 'SUCCESS', {}, '1700000000.invalid')).status, 401);
    assert.equal((await webhook('payment.success', 'SUCCESS', { paid_amount: '5.50', request_amount: '5.50' })).status, 400);
    // Invalid return signature must be rejected
    assert.match((await callback('SUCCESS', { signature: '0'.repeat(64) })).headers.get('location') || '', /status=unknown/);
    assert.equal(storedOrder.paymentStatus, 'PENDING');

    assert.match((await callback('PENDING')).headers.get('location') || '', /status=pending/);
    assert.match((await callback('FAILED')).headers.get('location') || '', /status=pending/);
    gatewayPayment = { merchantTxnId: order.sabpaisaClientTxnId, amountPaise: 55000, paidAmount: 0, status: 'EXPIRED' };
    assert.match((await callback('EXPIRED', { paid_amount: '0.00' })).headers.get('location') || '', /status=expired/);
    assert.equal(storedOrder.paymentStatus, 'PENDING');
    assert.equal(storedOrder.paymentStatus, 'PENDING');
    assert.equal((await request('/api/payments/sabpaisa/initiate', 'buyer', {
      orderId: order.id, agreeTerms: true,
    })).status, 409);
    assert.equal(storedOrder.sabpaisaClientTxnId, order.sabpaisaClientTxnId);
    assert.equal((await request('/api/downloads/linknest-pro/token', 'buyer', {})).status, 403);

    gatewayPayment = {
      paymentId: 'pay_demo_2',
      merchantTxnId: 'another-order',
      amount: 55000,
      paidAmount: 550,
      status: 'SUCCESS',
    };
    assert.equal((await (await reconcile()).json()).success, false);

    gatewayPayment = {
      paymentId: 'pay_demo_2',
      merchantTxnId: order.sabpaisaClientTxnId,
      amount: 550,
      paidAmount: 5.5,
      status: 'SUCCESS',
    };
    assert.equal((await (await reconcile()).json()).success, false);
    assert.equal(storedOrder.paymentStatus, 'PENDING');

    gatewayPayment = {
      paymentId: 'pay_demo_2',
      merchantTxnId: order.sabpaisaClientTxnId,
      amount: 55000,
      paidAmount: 550,
      status: 'FAILED',
    };
    assert.equal((await (await reconcile()).json()).status, 'FAILED');
    assert.equal((await (await webhook('payment.failed', 'FAILED')).json()).status, 'FAILED');
    assert.equal(storedOrder.paymentStatus, 'PENDING');

    const manualPaid = await originalFetch(`${baseUrl}/api/admin/orders/${order.id}/status`, {
      method: 'PUT', headers: { Cookie: 'sid=admin', 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'PAID', paymentStatus: 'PAID' }),
    });
    assert.equal(manualPaid.status, 400);

    // A valid signed browser return remains pending if enquiry fails; authenticated webhook confirms payment.
    gatewayAvailable = false;
    const paidCallback = await callback('SUCCESS');
    assert.match(paidCallback.headers.get('location') || '', /status=pending/);
    assert.equal(storedOrder.paymentStatus, 'PENDING');
    assert.doesNotMatch(paidCallback.headers.get('location') || '', /attacker\.example/);
    assert.equal((await webhook('payment.success', 'SUCCESS')).status, 200);
    assert.equal(storedOrder.paymentStatus, 'PAID');
    assert.equal(storedOrder.paymentProvider, 'SabPaisa');
    assert.equal(storedOrder.invoiceNumber, `INV-${order.id}`);
    assert.match(storedOrder.paymentVerifiedAt, /^\d{4}-\d{2}-\d{2}T/);
    assert.match(storedOrder.deliveredAt, /^\d{4}-\d{2}-\d{2}T/);
    assert.equal(storedOrder.deliveryStatus, 'DELIVERED');
    const invoiceResponse = await request(`/api/orders/${order.id}/invoice`);
    assert.equal(invoiceResponse.status, 200);
    assert.equal(invoiceResponse.headers.get('content-type'), 'application/pdf');
    assert.equal((await (await request('/api/user/downloads')).json()).downloads.length, 1);
    assert.equal(storedOrder.sabpaisaClientTxnId, order.sabpaisaClientTxnId);
    assert.equal(storedOrder.transactionId, 'SP-TXN-12345');
    assert.equal(savedDownloads.length, 1);
    assert.equal(purchases[0].downloadCount, 2);
    assert.equal((await (await reconcile()).json()).status, 'PAID');
    assert.equal(savedDownloads.length, 1);
    assert.equal(purchases[0].downloadCount, 2);
    assert.deepEqual(
      gatewayRequests,
      Array(9).fill('https://staging-sb-merchant-api.sabpaisa.in/api/v2/payments/enquiry'),
    );

    assert.match((await callback('FAILED')).headers.get('location') || '', /status=success/);
    assert.equal(storedOrder.paymentStatus, 'PAID');

    const tokenResponse = await request('/api/downloads/linknest-pro/token', 'buyer', { orderId: order.id });
    assert.equal(tokenResponse.status, 200);
    const issuedToken = (await tokenResponse.json()).token;
    assert.equal((await request('/api/downloads/linknest-pro/token', 'stranger', { orderId: order.id })).status, 403);

    const delivered = await request(`/api/downloads/stream?token=${encodeURIComponent(issuedToken)}`);
    assert.equal(delivered.status, 200);
    assert.equal(delivered.headers.get('content-type'), 'application/zip');
    assert.deepEqual(Buffer.from(await delivered.arrayBuffer()), Buffer.from([0x50, 0x4b, 0x03, 0x04]));
    assert.equal(purchases[0].downloadCount, 3);
    assert.equal((await request(`/api/downloads/stream?token=${encodeURIComponent(issuedToken)}`)).status, 403);

    const secondTokenResponse = await request('/api/downloads/linknest-pro/token', 'buyer', { orderId: order.id });
    assert.equal(secondTokenResponse.status, 200);
    const revokedToken = (await secondTokenResponse.json()).token;

    const revoke = await originalFetch(`${baseUrl}/api/admin/orders/${order.id}/status`, {
      method: 'PUT', headers: { Cookie: 'sid=admin', 'Content-Type': 'application/json' },
      body: JSON.stringify({ deliveryStatus: 'REVOKED' }),
    });
    assert.equal(revoke.status, 200);
    assert.equal((await request('/api/downloads/linknest-pro/token', 'buyer', { orderId: order.id })).status, 403);
    assert.equal((await (await request('/api/user/downloads')).json()).downloads.length, 0);
    assert.equal((await request(`/api/downloads/stream?token=${encodeURIComponent(revokedToken)}`)).status, 403);
    assert.equal((await request(`/api/invoices/email?token=${invoiceToken}`)).status, 403);
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, val] of Object.entries(prevEnv)) {
      if (val === undefined) delete process.env[key];
      else process.env[key] = val;
    }
  }
});
