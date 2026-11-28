import assert from 'node:assert/strict';
import { once } from 'node:events';
import { AddressInfo } from 'node:net';
import test from 'node:test';
import { AuthServiceServer } from './auth';
import { FirebaseRtdb } from './firebaseRtdb';
import { AuditLogger } from './audit';
import { decryptSabpaisaPayload, encryptSabpaisaPayload, parseSabpaisaResponse } from './sabpaisa';

const PROD_CLIENT_CODE = 'SPPROD1';
const PROD_AUTH_KEY = '0123456789abcdef0123456789abcdef'; // 32 bytes -> AES-256-CBC
const PROD_AUTH_IV = 'abcdef0123456789';                  // 16 bytes

test('production SabPaisa initiation encrypts payload and signed notifications deliver without status enquiry lookup', async (context) => {
  const prevEnv = {
    SABPAISA_CLIENT_CODE: process.env.SABPAISA_CLIENT_CODE,
    SABPAISA_TRANS_USERNAME: process.env.SABPAISA_TRANS_USERNAME,
    SABPAISA_TRANS_PASSWORD: process.env.SABPAISA_TRANS_PASSWORD,
    SABPAISA_AUTH_KEY: process.env.SABPAISA_AUTH_KEY,
    SABPAISA_AUTH_IV: process.env.SABPAISA_AUTH_IV,
    SABPAISA_ENV: process.env.SABPAISA_ENV,
    APP_URL: process.env.APP_URL,
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    RESEND_FROM_EMAIL: process.env.RESEND_FROM_EMAIL,
  };
  process.env.SABPAISA_CLIENT_CODE = PROD_CLIENT_CODE;
  process.env.SABPAISA_TRANS_USERNAME = 'spuser_prod';
  process.env.SABPAISA_TRANS_PASSWORD = 'sppass_prod';
  process.env.SABPAISA_AUTH_KEY = PROD_AUTH_KEY;
  process.env.SABPAISA_AUTH_IV = PROD_AUTH_IV;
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
      if (url === 'https://txnenquiry.sabpaisa.in/SPTxtnEnquiry/getTxnStatusByClientxnId') {
        gatewayRequests.push(url);
        if (!gatewayAvailable) throw new Error('Synthetic dashboard outage');
        const body = JSON.parse(init?.body || '{}');
        const decryptedReq = parseSabpaisaResponse(
          decryptSabpaisaPayload(body.statusTransEncData, PROD_AUTH_KEY, PROD_AUTH_IV),
        );
        const clientTxnId = decryptedReq.clientTxnId || '';
        assert.ok(clientTxnId && orders.has(clientTxnId));
        const statusPlain = new URLSearchParams({
          status: 'SUCCESS',
          statusCode: '0000',
          clientCode: PROD_CLIENT_CODE,
          clientTxnId,
          amount: '550.00',
          paidAmount: '550.00',
          sabpaisaTxnId: `provider-${clientTxnId}`,
        }).toString();
        return Response.json({
          clientCode: PROD_CLIENT_CODE,
          statusResponseData: encryptSabpaisaPayload(statusPlain, PROD_AUTH_KEY, PROD_AUTH_IV),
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
    assert.equal(initJson.gatewayUrl, 'https://securepay.sabpaisa.in/SabPaisa/sabPaisaInit?v=1');
    assert.equal(initJson.clientCode, PROD_CLIENT_CODE);
    assert.equal(initJson.environment, 'prod');

    const decryptedInit = parseSabpaisaResponse(
      decryptSabpaisaPayload(initJson.encData, PROD_AUTH_KEY, PROD_AUTH_IV),
    );
    assert.equal(decryptedInit.payerName, 'Demo Buyer');
    assert.equal(decryptedInit.payerEmail, 'buyer@example.test');
    assert.equal(decryptedInit.payerMobile, '9876543210');
    assert.equal(decryptedInit.amount, '550.00');
    assert.equal(decryptedInit.clientCode, PROD_CLIENT_CODE);
    assert.equal(decryptedInit.callbackUrl, 'https://store.example.test/api/payments/sabpaisa/callback');
    assert.equal(orders.get('prod-initiate-1').termsAccepted, true);
    assert.equal(orders.get('prod-initiate-1').paymentInitiationIp, '127.0.0.1');
    assert.equal(orders.get('prod-initiate-1').paymentProvider, 'SabPaisa');
    assert.equal(orders.get('prod-initiate-1').requestId, 'synthetic-request-1');

    const manual = await originalFetch(`${base}/api/payments/sabpaisa/reconcile/prod-manual-1`, {
      method: 'POST', headers: { Cookie: 'sid=buyer' },
    });
    assert.equal(manual.status, 200);
    assert.equal((await manual.json()).status, 'PAID');
    assert.equal(orders.get('prod-manual-1').deliveryStatus, 'DELIVERED');
    assert.equal(orders.get('prod-manual-1').emailDelivery.status, 'sent');
    gatewayAvailable = false;

    const makeEncryptedPayload = (clientTxnId: string) => encryptSabpaisaPayload(
      new URLSearchParams({
        payerName: 'Demo Buyer',
        payerEmail: 'buyer@example.test',
        payerMobile: '9876543210',
        clientTxnId,
        amount: '550.00',
        paidAmount: '550.00',
        clientCode: PROD_CLIENT_CODE,
        status: 'SUCCESS',
        statusCode: '0000',
        sabpaisaTxnId: `SP-${clientTxnId}`,
        bankTxnId: `BANK-${clientTxnId}`,
      }).toString(),
      PROD_AUTH_KEY,
      PROD_AUTH_IV,
    );

    const notify = () => originalFetch(`${base}/api/payments/sabpaisa/webhook`, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ encResponse: makeEncryptedPayload('prod-webhook-1') }),
    });
    assert.equal((await notify()).status, 200);
    assert.equal(orders.get('prod-webhook-1').paymentStatus, 'PAID');
    assert.equal(orders.get('prod-webhook-1').deliveryStatus, 'DELIVERED');
    assert.equal(orders.get('prod-webhook-1').emailDelivery.status, 'sent');
    assert.match(orders.get('prod-webhook-1').paymentVerifiedAt, /^\d{4}-\d\d-\d\dT/);
    assert.equal(orders.get('prod-webhook-1').invoiceNumber, 'INV-prod-webhook-1');
    assert.equal(purchases.length, 2);
    assert.equal(downloads.length, 2);
    assert.equal(sentEmails.length, 2);
    assert.equal((await notify()).status, 200);
    assert.equal(gatewayRequests.length, 1);
    assert.equal(purchases.length, 2);
    assert.equal(downloads.length, 2);
    assert.equal(sentEmails.length, 2);

    const callback = await originalFetch(`${base}/api/payments/sabpaisa/callback`, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ encResponse: makeEncryptedPayload('prod-callback-1') }),
      redirect: 'manual',
    });
    assert.equal(callback.status, 302);
    assert.match(callback.headers.get('location') || '', /status=success/);
    assert.equal(orders.get('prod-callback-1').deliveryStatus, 'DELIVERED');
    assert.equal(orders.get('prod-callback-1').emailDelivery.status, 'sent');
    assert.equal(sentEmails.length, 3);
    assert.equal(sentEmails[2].to, 'buyer@example.test');
    assert.equal(sentEmails[2].attachments[0].filename, 'invoice-prod-callback-1.pdf');
    assert.equal(gatewayRequests.length, 1);
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, val] of Object.entries(prevEnv)) {
      if (val === undefined) delete process.env[key];
      else process.env[key] = val;
    }
  }
});
