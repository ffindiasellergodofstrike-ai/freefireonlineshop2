import assert from 'node:assert/strict';
import test from 'node:test';
import { FirebaseRtdb } from './firebaseRtdb';
import {
  findPaidPurchase,
  isPaidOrderForProduct,
  matchesSabpaisaPaymentIdentity,
  matchesVerifiedSabpaisaPayment,
} from './paymentAccess';

const paidOrder = {
  id: 'order-1', orderNumber: 'order-1', userId: 'buyer-1', total: 550,
  status: 'PAID', paymentStatus: 'PAID', paymentProvider: 'SabPaisa',
  transactionId: 'sp-txn-1', sabpaisaClientTxnId: 'order-1',
  deliveryStatus: 'DELIVERED', downloadStatus: 'AVAILABLE',
  items: [{ productId: 'linknest-pro' }],
};

const purchase = {
  purchaseId: 'purchase-1', orderId: 'order-1', userId: 'buyer-1',
  productId: 'linknest-pro', accessStatus: 'active', downloadCount: 0, downloadLimit: 10,
};

test('order lookup never returns a global order belonging to another user', async (context) => {
  assert.equal(await FirebaseRtdb.getGlobalOrder('../users/buyer-1'), null);
  context.mock.method(FirebaseRtdb, 'getGlobalOrder', async () => paidOrder);
  assert.equal(await FirebaseRtdb.getUserOrderById('buyer-2', 'order-1'), null);
  assert.deepEqual(await FirebaseRtdb.getUserOrderById('buyer-1', 'order-1'), paidOrder);
});

test('active purchase alone cannot authorize an unpaid, revoked or manually marked paid order', async (context) => {
  let currentOrder: any = { ...paidOrder, paymentStatus: 'PENDING' };
  context.mock.method(FirebaseRtdb, 'getUserPurchases', async () => [purchase]);
  context.mock.method(FirebaseRtdb, 'getGlobalOrder', async () => currentOrder);

  assert.equal(await findPaidPurchase('buyer-1', 'linknest-pro'), null);
  currentOrder = { ...paidOrder, paymentStatus: 'FAILED' };
  assert.equal(await findPaidPurchase('buyer-1', 'linknest-pro'), null);
  currentOrder = { ...paidOrder, paymentProvider: undefined, transactionId: undefined };
  assert.equal(await findPaidPurchase('buyer-1', 'linknest-pro'), null);
  currentOrder = { ...paidOrder, deliveryStatus: 'REVOKED' };
  assert.equal(await findPaidPurchase('buyer-1', 'linknest-pro'), null);
  currentOrder = { ...paidOrder, status: 'PARTIALLY_REFUNDED' };
  assert.equal(await findPaidPurchase('buyer-1', 'linknest-pro'), null);
  currentOrder = paidOrder;
  assert.deepEqual(await findPaidPurchase('buyer-1', 'linknest-pro'), purchase);
});

test('download tokens stay bound to their buyer, purchase and order', async (context) => {
  context.mock.method(FirebaseRtdb, 'getUserPurchases', async () => [purchase]);
  context.mock.method(FirebaseRtdb, 'getGlobalOrder', async () => paidOrder);
  assert.equal(await findPaidPurchase('buyer-2', 'linknest-pro'), null);
  assert.equal(await findPaidPurchase('buyer-1', 'finora'), null);
  assert.equal(await findPaidPurchase('buyer-1', 'linknest-pro', 'other-purchase'), null);
  assert.equal(await findPaidPurchase('buyer-1', 'linknest-pro', 'purchase-1', 'other-order'), null);
  assert.equal(isPaidOrderForProduct({ ...paidOrder, userId: 'buyer-2' }, 'buyer-1', 'linknest-pro'), false);
});

test('SabPaisa verification checks clientCode, clientTxnId, statusCode and exact amount', () => {
  const providerPayment = {
    status: 'SUCCESS',
    statusCode: '0000',
    clientCode: 'SPDEMO1',
    clientTxnId: 'order-1',
    amount: '550.00',
    paidAmount: '550.00',
    sabpaisaTxnId: 'sp-txn-1',
  };
  assert.equal(matchesSabpaisaPaymentIdentity(providerPayment, paidOrder, 'SPDEMO1'), true);
  assert.equal(matchesVerifiedSabpaisaPayment(providerPayment, paidOrder, 'SPDEMO1'), true);
  assert.equal(matchesVerifiedSabpaisaPayment({ ...providerPayment, status: 'FAILED', statusCode: '0300' }, paidOrder, 'SPDEMO1'), false);
  assert.equal(matchesVerifiedSabpaisaPayment({ ...providerPayment, clientTxnId: 'other-order' }, paidOrder, 'SPDEMO1'), false);
  assert.equal(matchesVerifiedSabpaisaPayment({ ...providerPayment, paidAmount: '5.50', amount: '5.50' }, paidOrder, 'SPDEMO1'), false);
  assert.equal(matchesVerifiedSabpaisaPayment({ ...providerPayment, paidAmount: undefined, amount: undefined }, paidOrder, 'SPDEMO1'), false);
  assert.equal(matchesVerifiedSabpaisaPayment({ ...providerPayment, clientCode: 'OTHER' }, paidOrder, 'SPDEMO1'), false);
});
