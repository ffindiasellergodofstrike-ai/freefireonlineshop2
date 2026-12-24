import assert from 'node:assert/strict';
import { once } from 'node:events';
import { AddressInfo } from 'node:net';
import { Readable } from 'node:stream';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { FirebaseRtdb } from './firebaseRtdb';
import { AuditLogger } from './audit';
import { SecureFileManager } from './secureFiles';
import { computeSabpaisaWebhookHmacBase64 } from './sabpaisa';

const TEST_CLIENT_CODE = 'GARE1';
const TEST_API_KEY = 'sp_guest_demo_key_123';
const TEST_SECRET_KEY = 'sec_guest_demo_secret_123';

test('passwordless guest checkout creates session, blocks admin takeover, and delivers paid order via SabPaisa PG 3.0 email & dashboard', async (context) => {
  const prevEnv = {
    SABPAISA_CLIENT_CODE: process.env.SABPAISA_CLIENT_CODE,
    SABPAISA_API_KEY: process.env.SABPAISA_API_KEY,
    SABPAISA_SECRET_KEY: process.env.SABPAISA_SECRET_KEY,
    SABPAISA_WEBHOOK_SECRET: process.env.SABPAISA_WEBHOOK_SECRET,
    SABPAISA_ENV: process.env.SABPAISA_ENV,
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    RESEND_FROM_EMAIL: process.env.RESEND_FROM_EMAIL,
  };
  process.env.SABPAISA_CLIENT_CODE = TEST_CLIENT_CODE;
  process.env.SABPAISA_API_KEY = TEST_API_KEY;
  process.env.SABPAISA_SECRET_KEY = TEST_SECRET_KEY;
  delete process.env.SABPAISA_WEBHOOK_SECRET;
  process.env.SABPAISA_ENV = 'test';
  process.env.RESEND_API_KEY = 're_synthetic';
  process.env.RESEND_FROM_EMAIL = 'FFDigital <orders@example.test>';

  const rtdbStore = new Map<string, any>();
  const ordersStore = new Map<string, any>();
  const usersStore = new Map<string, any>();
  const purchasesStore = new Map<string, any>();
  const downloadsStore = new Map<string, any>();
  const sentEmails: any[] = [];
  const auditEvents: any[] = [];
  const originalFetch = globalThis.fetch;

  usersStore.set('admin-user-1', {
    profile: {
      id: 'admin-user-1',
      name: 'Store Admin',
      email: 'admin@example.test',
      mobile: '9999999999',
      role: 'admin',
    },
  });

  try {
    const { app } = await import('./app');

    context.mock.method(FirebaseRtdb, 'findUserIdByIdentifier', async (identifier: string) => {
      const clean = identifier.trim().toLowerCase();
      for (const [uid, record] of usersStore.entries()) {
        if (record.profile?.email?.toLowerCase() === clean) return uid;
      }
      return null;
    });
    context.mock.method(FirebaseRtdb, 'createGuestUserRecord', async (userId: string, profile: any) => {
      usersStore.set(userId, { profile });
      return true;
    });
    context.mock.method(FirebaseRtdb, 'getUserProfile', async (userId: string) => usersStore.get(userId)?.profile || null);
    context.mock.method(FirebaseRtdb, 'updateUserProfile', async (userId: string, data: any) => {
      const entry = usersStore.get(userId);
      if (!entry) return null;
      entry.profile = { ...entry.profile, ...data };
      return entry.profile;
    });
    context.mock.method(FirebaseRtdb, 'get', async (path: string) => rtdbStore.get(path) || null);
    context.mock.method(FirebaseRtdb, 'set', async (path: string, value: any) => {
      rtdbStore.set(path, structuredClone(value));
      return value;
    });
    context.mock.method(FirebaseRtdb, 'delete', async (path: string) => rtdbStore.delete(path));
    context.mock.method(FirebaseRtdb, 'getAllProducts', async () => []);
    context.mock.method(FirebaseRtdb, 'saveGlobalOrder', async (order: any) => {
      ordersStore.set(order.id, structuredClone(order));
    });
    context.mock.method(FirebaseRtdb, 'getGlobalOrder', async (idOrTxn: string) => {
      if (ordersStore.has(idOrTxn)) return structuredClone(ordersStore.get(idOrTxn));
      for (const o of ordersStore.values()) {
        if (o.sabpaisaClientTxnId === idOrTxn || o.transactionId === idOrTxn || o.orderNumber === idOrTxn) {
          return structuredClone(o);
        }
      }
      return null;
    });
    context.mock.method(FirebaseRtdb, 'getUserOrderById', async (userId: string, orderId: string) => {
      const o = ordersStore.get(orderId);
      return o && o.userId === userId ? structuredClone(o) : null;
    });
    context.mock.method(FirebaseRtdb, 'getUserOrders', async (userId: string) =>
      [...ordersStore.values()].filter((o) => o.userId === userId)
    );
    context.mock.method(FirebaseRtdb, 'getUserPurchases', async (userId: string) =>
      [...purchasesStore.values()].filter((p) => p.userId === userId)
    );
    context.mock.method(FirebaseRtdb, 'savePurchase', async (_userId: string, purchaseId: string, data: any) => {
      purchasesStore.set(purchaseId, structuredClone(data));
    });
    context.mock.method(FirebaseRtdb, 'getUserDownloads', async (userId: string) =>
      [...downloadsStore.values()].filter((d) => d.userId === userId)
    );
    context.mock.method(FirebaseRtdb, 'saveUserDownload', async (userId: string, downloadId: string, data: any) => {
      downloadsStore.set(downloadId, { ...structuredClone(data), userId });
    });
    context.mock.method(AuditLogger, 'log', async (event: unknown) => { auditEvents.push(event); });
    const testZip = Buffer.from('504b0506000000000000000000000000000000000000', 'hex');
    context.mock.method(SecureFileManager, 'openProductFile', async () => ({
      stream: Readable.from([testZip]),
      contentLength: testZip.length,
    }));

    globalThis.fetch = async (input: any, init?: any) => {
      const url = String(input);
      if (url.startsWith('https://api.resend.com/emails')) {
        sentEmails.push(JSON.parse(init?.body));
        return Response.json({ id: `email-${sentEmails.length}` });
      }
      if (url === 'https://staging-sb-merchant-api.sabpaisa.in/api/v2/payments') {
        const headers = init?.headers || {};
        assert.equal(headers['X-Api-Key'], TEST_API_KEY);
        assert.equal(headers['X-Merchant-Id'], TEST_CLIENT_CODE);
        return Response.json({
          paymentId: 'pay_guest_999',
          checkoutUrl: 'https://staging-checkout.sabpaisa.in/pay/pay_guest_999',
          clientSecret: 'synthetic_guest_session_secret',
          status: 'INITIATED',
        });
      }
      return originalFetch(input, init);
    };

    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    context.after(() => server.close());
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    // 1. Block admin email hijack via passwordless guest checkout
    const hijackRes = await originalFetch(`${base}/api/auth/guest-checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Attacker', email: 'admin@example.test', mobile: '9876543210' }),
    });
    assert.equal(hijackRes.status, 400);

    // 2. Reject invalid mobile number
    const badMobileRes = await originalFetch(`${base}/api/auth/guest-checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Rahul Kumar', email: 'rahul@example.test', mobile: '12345' }),
    });
    assert.equal(badMobileRes.status, 400);

    // 3. Create passwordless guest session cleanly with Name, Email, Mobile
    const guestRes = await originalFetch(`${base}/api/auth/guest-checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Rahul Kumar', email: 'rahul@example.test', mobile: '9876543210' }),
    });
    assert.equal(guestRes.status, 200);
    const guestJson = await guestRes.json();
    assert.equal(guestJson.success, true);
    assert.equal(guestJson.user.isGuest, true);
    assert.equal(guestJson.user.role, 'customer');
    assert.equal(guestJson.user.email, 'rahul@example.test');
    const setCookieHeader = guestRes.headers.get('set-cookie') || '';
    const sidMatch = setCookieHeader.match(/sid=([^;]+)/);
    assert.ok(sidMatch, 'expected sid cookie to be set');
    const sidCookie = `sid=${sidMatch[1]}`;

    // Confirm admin endpoints are still forbidden for guest session
    const adminCheck = await originalFetch(`${base}/api/admin/me`, {
      headers: { Cookie: sidCookie },
    });
    assert.equal(adminCheck.status, 403);

    // The same digital product cannot appear twice in a single order.
    for (const items of [
      [{ productId: 'linknest-pro', quantity: 2 }],
      [{ productId: 'linknest-pro', quantity: 1 }, { product: { id: 'linknest-pro' } }],
    ]) {
      const rejected = await originalFetch(`${base}/api/user/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: sidCookie },
        body: JSON.stringify({ items }),
      });
      assert.equal(rejected.status, 400);
      assert.match((await rejected.json()).message, /only once per order/);
    }
    assert.equal(ordersStore.size, 0);

    // 4. Create an order for two different products directly as a guest customer.
    const orderRes = await originalFetch(`${base}/api/user/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: sidCookie },
      body: JSON.stringify({
        items: [{ productId: 'linknest-pro', quantity: 1 }, { productId: 'neura-ai', quantity: 1 }],
        customer: {
          fullName: 'Rahul Kumar',
          email: 'rahul@example.test',
          phone: '9876543210',
          country: 'India',
        },
        paymentMethod: 'SabPaisa UPI/Cards/Netbanking',
      }),
    });
    assert.equal(orderRes.status, 201);
    const orderJson = await orderRes.json();
    const createdOrder = orderJson.order;
    assert.equal(createdOrder.userId, guestJson.user.id);
    assert.equal(createdOrder.items.length, 2);
    assert.deepEqual(createdOrder.items.map((item: any) => item.quantity), [1, 1]);
    assert.equal(createdOrder.total, 1300);

    // 5. Initiate SabPaisa PG 3.0 checkout cleanly
    const initRes = await originalFetch(`${base}/api/payments/sabpaisa/initiate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: sidCookie },
      body: JSON.stringify({ orderId: createdOrder.id, agreeTerms: true }),
    });
    assert.equal(initRes.status, 200);
    const initJson = await initRes.json();
    assert.ok(initJson.clientTxnId);
    assert.equal(initJson.checkoutUrl, 'https://staging-checkout.sabpaisa.in/pay/pay_guest_999?clientSecret=synthetic_guest_session_secret');
    assert.equal(initJson.clientSecret, undefined);

    // 6. Simulate signed PG 3.0 SabPaisa webhook confirming payment
    const webhookRawBody = JSON.stringify({
      event: 'payment.success',
      txn_id: 'SP-GUEST-999',
      merchant_txn_id: initJson.clientTxnId,
      status: 'SUCCESS',
      request_amount: Number(createdOrder.total).toFixed(2),
      paid_amount: Number(createdOrder.total).toFixed(2),
      currency: 'INR',
      payment_mode: 'UPI',
      bank_txn_id: 'BANK-GUEST-999',
    });
    const ts = String(Math.floor(Date.now() / 1000));
    const sig = computeSabpaisaWebhookHmacBase64(`${ts}.${webhookRawBody}`, TEST_SECRET_KEY);

    const webhookRes = await originalFetch(`${base}/api/payments/sabpaisa/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-SabPaisa-Signature': `${ts}.${sig}`,
      },
      body: webhookRawBody,
    });
    assert.equal(webhookRes.status, 200);

    // 7. Verify email delivery, invoice access, and customer dashboard orders
    assert.equal(sentEmails.length, 1);
    assert.equal(sentEmails[0].to, 'rahul@example.test');
    assert.equal(sentEmails[0].attachments[0].filename, `invoice-${createdOrder.id}.pdf`);
    const confirmationPath = sentEmails[0].text.match(/\/api\/downloads\/email\/confirm\?token=[A-Za-z0-9_-]{43}/)?.[0];
    assert.ok(confirmationPath);
    const confirmation = await originalFetch(base + confirmationPath);
    assert.equal(confirmation.status, 200);
    assert.match(await confirmation.text(), /Download ZIP/);
    assert.equal(auditEvents.filter(event => event.eventType === 'EMAIL_DOWNLOAD_LINK_REQUESTED').length, 1);
    assert.equal(auditEvents.filter(event => event.eventType === 'DOWNLOAD_COMPLETED').length, 0);

    const emailToken = new URL(base + confirmationPath).searchParams.get('token')!;
    const download = await originalFetch(`${base}/api/downloads/email`, {
      method: 'POST',
      body: new URLSearchParams({ token: emailToken }),
    });
    assert.equal(download.status, 200);
    assert.deepEqual(Buffer.from(await download.arrayBuffer()), testZip);
    for (let attempt = 0; attempt < 10 && !auditEvents.some(event => event.eventType === 'DOWNLOAD_COMPLETED'); attempt++) {
      await delay(10);
    }
    const completed = auditEvents.find(event => event.eventType === 'DOWNLOAD_COMPLETED');
    assert.equal(completed?.orderId, createdOrder.id);
    assert.equal(completed?.productId, 'linknest-pro');
    assert.equal(completed?.source, 'EMAIL_DOWNLOAD');
    assert.equal(completed?.ip, '127.0.0.1');


    const userOrdersRes = await originalFetch(`${base}/api/user/orders`, {
      headers: { Cookie: sidCookie },
    });
    assert.equal(userOrdersRes.status, 200);
    const userOrdersJson = await userOrdersRes.json();
    assert.equal(userOrdersJson.orders.length, 1);
    assert.equal(userOrdersJson.orders[0].paymentStatus, 'PAID');
    assert.equal(userOrdersJson.orders[0].paymentProvider, 'SabPaisa');
    assert.equal(userOrdersJson.orders[0].deliveryStatus, 'DELIVERED');

    const tokenRes = await originalFetch(`${base}/api/downloads/linknest-pro/token`, {
      method: 'POST',
      headers: { Cookie: sidCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId: createdOrder.id }),
    });
    assert.equal(tokenRes.status, 200);
    const tokenJson = await tokenRes.json();
    assert.equal(tokenJson.success, true);

    const invoiceRes = await originalFetch(`${base}/api/orders/${createdOrder.id}/invoice`, {
      headers: { Cookie: sidCookie },
    });
    assert.equal(invoiceRes.status, 200);
    assert.equal(invoiceRes.headers.get('content-type'), 'application/pdf');
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, val] of Object.entries(prevEnv)) {
      if (val === undefined) delete process.env[key];
      else process.env[key] = val;
    }
  }
});
