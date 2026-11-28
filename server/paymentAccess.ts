import { FirebaseRtdb } from './firebaseRtdb';
import { isSabpaisaSuccess, type SabpaisaResponseParams } from './sabpaisa';

export function isPaidOrderForProduct(order: any, userId: string, productId: string): boolean {
  return Boolean(
    order && order.userId === userId &&
    String(order.paymentStatus).toUpperCase() === 'PAID' &&
    order.paymentProvider === 'SabPaisa' && Boolean(order.transactionId) &&
    !['REFUNDED', 'PARTIALLY_REFUNDED', 'REVOKED', 'CANCELLED', 'FAILED'].includes(String(order.status).toUpperCase()) &&
    order.deliveryStatus === 'DELIVERED' && order.downloadStatus === 'AVAILABLE' &&
    Array.isArray(order.items) && order.items.some((item: any) => item.productId === productId)
  );
}

export async function findPaidPurchase(
  userId: string,
  productId: string,
  purchaseId?: string,
  orderId?: string
): Promise<any | null> {
  const purchases = await FirebaseRtdb.getUserPurchases(userId);
  for (const purchase of purchases) {
    if (!purchase || purchase.userId !== userId || purchase.productId !== productId ||
        purchase.accessStatus !== 'active' || !purchase.orderId || !purchase.purchaseId ||
        (purchaseId && purchase.purchaseId !== purchaseId) ||
        (orderId && purchase.orderId !== orderId)) continue;
    const order = await FirebaseRtdb.getGlobalOrder(purchase.orderId);
    if (isPaidOrderForProduct(order, userId, productId)) return purchase;
  }
  return null;
}

export function matchesSabpaisaPaymentIdentity(
  data: SabpaisaResponseParams | null | undefined,
  order: any,
  clientCode: string,
): boolean {
  const expectedAmount = Number(order?.total);
  const rawReceived = data?.paidAmount !== undefined && data?.paidAmount !== '' && data?.paidAmount !== 'null'
    ? data.paidAmount
    : data?.amount;
  const receivedAmount = Number(rawReceived);
  const expectedTxnId = order?.sabpaisaClientTxnId || order?.transactionId || order?.orderNumber || order?.id;

  return Boolean(
    data &&
    order &&
    expectedTxnId &&
    data.clientTxnId === expectedTxnId &&
    (!data.clientCode || data.clientCode === clientCode) &&
    Number.isFinite(expectedAmount) && expectedAmount > 0 &&
    Number.isFinite(receivedAmount) && receivedAmount > 0 &&
    Math.round(expectedAmount * 100) === Math.round(receivedAmount * 100)
  );
}

export function matchesVerifiedSabpaisaPayment(
  data: SabpaisaResponseParams | null | undefined,
  order: any,
  clientCode: string,
): boolean {
  return matchesSabpaisaPaymentIdentity(data, order, clientCode) && isSabpaisaSuccess(data);
}
