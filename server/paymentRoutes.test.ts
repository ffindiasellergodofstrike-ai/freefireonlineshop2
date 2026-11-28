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
import { encryptSabpaisaPayload } from './sabpaisa';

const TEST_CLIENT_CODE = 'SPDEMO1';
const TEST_AUTH_KEY = '0123456789abcdef'; // 16 bytes -> AES-128-CBC
const TEST_AUTH_IV = 'fedcba9876543210';  // 16 bytes IV

test('HTTP SabPaisa payment flow denies unpaid downloads and unverified payments, then revokes access', async (context) => {
  const prevEnv = {
    SABPAISA_CLIENT_CODE: process.env.SABPAISA_CLIENT_CODE,
    SABPAISA_TRANS_USERNAME: process.env.SABPAISA_TRANS_USERNAME,
    SABPAISA_TRANS_PASSWORD: process.env.SABPAISA_TRANS_PASSWORD,
    SABPAISA_AUTH_KEY: process.env.SABPAISA_AUTH_KEY,
    SABPAISA_AUTH_IV: process.env.SABPAISA_AUTH_IV,
    SABPAISA_ENV: process.env.SABPAISA_ENV,
  };
  process.env.SABPAISA_CLIENT_CODE = TEST_CLIENT_CODE;
  process.env.SABPAISA_TRANS_USERNAME = 'spuser_demo';
  process.env.SABPAISA_TRANS_PASSWORD = 'sppass_demo';
  process.env.SABPAISA_AUTH_KEY = TEST_AUTH_KEY;
  process.env.SABPAISA_AUTH_IV = TEST_AUTH_IV;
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
  let gatewayPayment: Record<string, string> = {
    status: 'INITIATED',
    statusCode: '0100',
    clientCode: TEST_CLIENT_CODE,
    clientTxnId: order.sabpaisaClientTxnId,
    amount: '550.00',
    paidAmount: '550.00',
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
      if (url.startsWith('https://stage-txnenquiry.sabpaisa.in/')) {
        gatewayRequests.push(url);
        const body = JSON.parse(init?.body || '{}');
        assert.equal(body.clientCode, TEST_CLIENT_CODE);
        assert.ok(body.statusTransEncData);
        if (!gatewayAvailable) throw new Error('Synthetic gateway outage');
        const plainStatus = new URLSearchParams(gatewayPayment).toString();
        return Response.json({
          clientCode: TEST_CLIENT_CODE,
          statusResponseData: encryptSabpaisaPayload(plainStatus, TEST_AUTH_KEY, TEST_AUTH_IV),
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
    const signedNotification = (
      status: string,
      statusCode: string,
      endpoint: 'callback' | 'webhook' = 'callback',
      overrides: Record<string, string> = {},
    ) => {
      const params: Record<string, string> = {
        payerName: 'Demo Buyer',
        payerEmail: 'demo@example.test',
        payerMobile: '9999999999',
        clientTxnId: order.sabpaisaClientTxnId,
        amount: '550.00',
        paidAmount: '550.00',
        clientCode: TEST_CLIENT_CODE,
        status,
        statusCode,
        sabpaisaTxnId: 'SP-TXN-12345',
        bankTxnId: 'BANK-999',
        ...overrides,
      };
      const encResponse = overrides.encResponse ?? encryptSabpaisaPayload(
        new URLSearchParams(params).toString(),
        TEST_AUTH_KEY,
        TEST_AUTH_IV,
      );
      return originalFetch(`${baseUrl}/api/payments/sabpaisa/${endpoint}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Origin: 'https://attacker.example',
        },
        body: new URLSearchParams({ encResponse }),
        redirect: 'manual',
      });
    };
    const callback = (status: string, statusCode: string) => signedNotification(status, statusCode, 'callback');
    const webhook = (status: string, statusCode: string, overrides?: Record<string, string>) =>
      signedNotification(status, statusCode, 'webhook', overrides);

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
    assert.equal((await webhook('SUCCESS', '0000', { encResponse: 'invalid-cipher' })).status, 400);
    assert.equal((await webhook('SUCCESS', '0000', { amount: '5.50', paidAmount: '5.50' })).status, 400);
    assert.match((await callback('INITIATED', '0100')).headers.get('location') || '', /status=pending/);

    assert.match((await callback('FAILED', '0300')).headers.get('location') || '', /status=failed/);
    assert.equal(storedOrder.paymentStatus, 'PENDING');
    assert.equal((await request('/api/payments/sabpaisa/initiate', 'buyer', {
      orderId: order.id, agreeTerms: true,
    })).status, 409);
    assert.equal(storedOrder.sabpaisaClientTxnId, order.sabpaisaClientTxnId);
    assert.equal((await request('/api/downloads/linknest-pro/token', 'buyer', {})).status, 403);

    gatewayPayment = {
      status: 'SUCCESS', statusCode: '0000', clientCode: TEST_CLIENT_CODE,
      clientTxnId: 'another-order', amount: '550.00', paidAmount: '550.00',
    };
    assert.equal((await (await reconcile()).json()).success, false);
    gatewayPayment = {
      status: 'SUCCESS', statusCode: '0000', clientCode: TEST_CLIENT_CODE,
      clientTxnId: order.sabpaisaClientTxnId, amount: '5.50', paidAmount: '5.50',
    };
    assert.equal((await (await reconcile()).json()).success, false);
    assert.equal(storedOrder.paymentStatus, 'PENDING');

    gatewayPayment = {
      status: 'FAILED', statusCode: '0300', clientCode: TEST_CLIENT_CODE,
      clientTxnId: order.sabpaisaClientTxnId, amount: '550.00', paidAmount: '550.00',
    };
    assert.equal((await (await reconcile()).json()).status, 'FAILED');
    assert.equal((await (await webhook('FAILED', '0300')).json()).status, 'FAILED');
    assert.equal(storedOrder.paymentStatus, 'PENDING');

    const manualPaid = await originalFetch(`${baseUrl}/api/admin/orders/${order.id}/status`, {
      method: 'PUT', headers: { Cookie: 'sid=admin', 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'PAID', paymentStatus: 'PAID' }),
    });
    assert.equal(manualPaid.status, 400);

    gatewayAvailable = false;
    const paidCallback = await callback('SUCCESS', '0000');
    assert.match(paidCallback.headers.get('location') || '', /status=success/);
    assert.doesNotMatch(paidCallback.headers.get('location') || '', /attacker\.example/);
    assert.equal((await webhook('SUCCESS', '0000')).status, 200);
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
    assert.deepEqual(gatewayRequests, Array(6).fill('https://stage-txnenquiry.sabpaisa.in/SPTxtnEnquiry/getTxnStatusByClientxnId'));

    assert.match((await callback('FAILED', '0300')).headers.get('location') || '', /status=success/);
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
