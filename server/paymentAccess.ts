import { FirebaseRtdb } from './firebaseRtdb';
import { isSabpaisaSuccess, type SabpaisaPaymentRecord } from './sabpaisa';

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
  record: SabpaisaPaymentRecord | null | undefined,
  order: any,
): boolean {
  const expectedAmountRupees = Number(order?.total);
  if (!record || !order || !Number.isFinite(expectedAmountRupees) || expectedAmountRupees <= 0) {
    return false;
  }
  const expectedPaise = Math.round(expectedAmountRupees * 100);
  const expectedTxnId = order?.sabpaisaClientTxnId || order?.transactionId || order?.orderNumber || order?.id;
  if (!expectedTxnId || !record.merchantTxnId || record.merchantTxnId !== expectedTxnId) {
    return false;
  }

  const rawAmount = Number(record.amountValue);
  if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
    return false;
  }

  const receivedPaise = record.amountUnit === 'paise'
    ? Math.round(rawAmount)
    : Math.round(rawAmount * 100);

  return receivedPaise === expectedPaise;
}

export function matchesVerifiedSabpaisaPayment(
  record: SabpaisaPaymentRecord | null | undefined,
  order: any,
): boolean {
  return matchesSabpaisaPaymentIdentity(record, order) && isSabpaisaSuccess(record);
}
