import { Order, OrderItem, CartItem, Product } from '../types';
import { AuthService } from './AuthService';

const ORDERS_STORAGE_KEY = 'ffdigital_customer_orders_v1';

const isDownloadableOrder = (order: Order): boolean =>
  order.paymentStatus?.toUpperCase() === 'PAID' && order.paymentProvider === 'SabPaisa' &&
  Boolean(order.transactionId) &&
  !['REFUNDED', 'PARTIALLY_REFUNDED', 'REVOKED', 'CANCELLED', 'FAILED'].includes(String(order.status).toUpperCase()) &&
  order.deliveryStatus === 'DELIVERED' && order.downloadStatus === 'AVAILABLE';

class OrderServiceImpl {
  private orders: Order[] = [];

  constructor() {
    this.loadOrdersFromStorage(AuthService.getCurrentUser()?.id);
    AuthService.subscribe((user) => {
      if (user) {
        this.loadOrdersFromStorage(user.id);
        void this.fetchUserOrders();
      } else {
        this.orders = [];
        try {
          localStorage.removeItem(ORDERS_STORAGE_KEY);
        } catch {}
      }
    });
  }

  private loadOrdersFromStorage(ownerId?: string): void {
    if (!ownerId) {
      this.orders = [];
      return;
    }
    try {
      const raw = localStorage.getItem(ORDERS_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.userId === ownerId && Array.isArray(parsed.orders)) {
        this.orders = parsed.orders;
      } else if (Array.isArray(parsed)) {
        this.orders = parsed.filter((o: Order) => o.userId === ownerId);
      }
    } catch {
      // Ignore malformed cache
    }
  }

  private persistOrdersToStorage(ownerId?: string): void {
    if (!ownerId) return;
    try {
      localStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify({
        userId: ownerId,
        orders: this.orders,
      }));
    } catch {
      // Ignore storage quota issues
    }
  }

  public saveOrderLocally(order: Order): void {
    if (!order || !order.id) return;
    const ownerId = order.userId || AuthService.getCurrentUser()?.id;
    const idx = this.orders.findIndex((o) => o.id === order.id);
    if (idx >= 0) {
      this.orders[idx] = order;
    } else {
      this.orders.unshift(order);
    }
    this.persistOrdersToStorage(ownerId);
  }

  public async fetchUserOrders(): Promise<Order[]> {
    const ownerId = AuthService.getCurrentUser()?.id;
    if (!ownerId) return [];
    try {
      const res = await fetch('/api/user/orders', {
        credentials: 'include',
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.orders)) {
          if (AuthService.getCurrentUser()?.id !== ownerId) return [];
          this.orders = data.orders.filter((order: Order) => order.userId === ownerId);
          this.persistOrdersToStorage(ownerId);
          if (this.orders.some((o) => o.paymentStatus?.toUpperCase() === 'PAID')) {
            AuthService.markCustomerPurchased();
          }
          return this.orders;
        }
      }
    } catch (err) {
      console.warn('Could not fetch user orders from backend:', err);
    }
    // Preserve browser-stored orders if server session is temporarily unavailable
    this.loadOrdersFromStorage(ownerId);
    return [...this.orders];
  }

  public async fetchOrderById(orderId: string): Promise<Order | null> {
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}`, {
        credentials: 'include',
        cache: 'no-store',
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.order) {
          this.saveOrderLocally(data.order);
          return data.order;
        }
      }
    } catch (err) {
      console.warn('Could not fetch order by ID:', err);
    }
    return this.getOrderById(orderId) || null;
  }

  public getOrders(): Order[] {
    return [...this.orders];
  }

  public getOrdersForUser(_email?: string): Order[] {
    const user = AuthService.getCurrentUser();
    return user ? this.orders.filter((order) => order.userId === user.id) : [];
  }

  public getUserOrders(email?: string): Order[] {
    return this.getOrdersForUser(email);
  }

  public getOrderById(id: string): Order | undefined {
    return this.orders.find((o) => o.id === id || o.orderNumber === id);
  }

  public getDownloads(): (OrderItem & { product: Product; quantity?: number })[] {
    const map = new Map<string, OrderItem & { product: Product; quantity?: number }>();
    this.orders
      .filter(isDownloadableOrder)
      .forEach((o) => {
        o.items.forEach((item) => {
          map.set(item.productId, item);
        });
      });
    return Array.from(map.values());
  }

  public getUserDownloads(email?: string): (OrderItem & { product: Product; quantity?: number })[] {
    const userOrders = this.getOrdersForUser(email);
    const map = new Map<string, OrderItem & { product: Product; quantity?: number }>();
    userOrders
      .filter(isDownloadableOrder)
      .forEach((o) => {
        o.items.forEach((item) => {
          map.set(item.productId, item);
        });
      });
    return Array.from(map.values());
  }

  /**
   * Create a pending order on the server
   */
  public async createPendingOrderAsync(
    cartItems: CartItem[],
    customer: { fullName: string; email: string; phone?: string; company?: string; country: string },
    discount = 0,
    discountCode?: string,
    paymentMethod = 'Credit Card'
  ): Promise<Order> {
    if (!AuthService.isAuthenticated()) {
      throw new Error('Could not initialize your customer session. Please check your details and retry.');
    }
    const res = await fetch('/api/user/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ items: cartItems, customer, discount, discountCode, paymentMethod }),
    });
    const data = await res.json();
    if (!res.ok || !data.success || !data.order) {
      throw new Error(data.message || 'Could not create an order. Please retry checkout.');
    }
    if (data.order.userId !== AuthService.getCurrentUser()?.id) {
      throw new Error('Your checkout session changed. Please retry submitting your details.');
    }
    this.saveOrderLocally(data.order);
    return data.order;
  }

  /**
   * Request a signed, short-lived download token from backend
   */
  public async requestDownloadToken(productId: string): Promise<{ success: boolean; token?: string; downloadUrl?: string; message?: string }> {
    try {
      const res = await fetch(`/api/downloads/${encodeURIComponent(productId)}/token`, {
        method: 'POST',
        credentials: 'include',
      });
      const data = await res.json();
      if (res.ok && data.success) {
        return {
          success: true,
          token: data.token,
          downloadUrl: data.downloadUrl,
        };
      }
      return {
        success: false,
        message: data.message || 'Download authorization denied.',
      };
    } catch (err: any) {
      return {
        success: false,
        message: err.message || 'Network error requesting download link.',
      };
    }
  }

}

export const OrderService = new OrderServiceImpl();
