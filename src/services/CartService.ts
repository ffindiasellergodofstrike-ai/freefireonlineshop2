import { CartItem, Product, Coupon } from '../types';
import { ProductService } from './ProductService';
import { AuthService } from './AuthService';

const CART_STORAGE_KEY = 'ffdigital_cart_v1';
const LEGACY_CART_STORAGE_KEY = 'freefireshop_cart_v1';
const COUPON_STORAGE_KEY = 'ffdigital_coupon_v1';
const LEGACY_COUPON_STORAGE_KEY = 'freefireshop_coupon_v1';

type CartListener = (cart: CartItem[], coupon: Coupon | null) => void;

class CartServiceImpl {
  private items: CartItem[] = [];
  private appliedCoupon: Coupon | null = null;
  private listeners: Set<CartListener> = new Set();
  private isSyncing = false;

  constructor() {
    this.loadFromStorage();
    let previousUserId: string | undefined;
    AuthService.subscribe((user) => {
      const userId = user?.id;
      if (userId === previousUserId) return;

      const wasSignedIn = previousUserId !== undefined;
      previousUserId = userId;
      if (userId) {
        void this.fetchUserCart();
      } else if (wasSignedIn) {
        // Clear the signed-in cart on logout, while keeping guest carts across reloads.
        this.items = [];
        this.appliedCoupon = null;
        this.saveToStorage();
      }
    });
  }

  private normalizeItems(rawItems: any[]): CartItem[] {
    const byProductId = new Map<string, CartItem>();

    for (const item of rawItems) {
      const fresh = ProductService.getProductById(item?.product?.id || item?.productId) || item?.product;
      if (!fresh?.id) continue;

      if (byProductId.has(fresh.id)) continue;

      byProductId.set(fresh.id, {
        product: fresh,
        price: fresh.price,
        quantity: 1,
        addedAt: item.addedAt || new Date().toISOString(),
      });
    }

    return Array.from(byProductId.values());
  }

  private loadFromStorage() {
    try {
      const stored = localStorage.getItem(CART_STORAGE_KEY) || localStorage.getItem(LEGACY_CART_STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        this.items = this.normalizeItems(Array.isArray(parsed) ? parsed : []);
      }
      const storedCoupon = localStorage.getItem(COUPON_STORAGE_KEY) || localStorage.getItem(LEGACY_COUPON_STORAGE_KEY);
      if (storedCoupon) {
        this.appliedCoupon = JSON.parse(storedCoupon);
      }
    } catch {
      this.items = [];
    }
  }

  private saveToStorage() {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(this.items));
      if (this.appliedCoupon) {
        localStorage.setItem(COUPON_STORAGE_KEY, JSON.stringify(this.appliedCoupon));
      } else {
        localStorage.removeItem(COUPON_STORAGE_KEY);
      }
    } catch {
      // Storage unavailable
    }
    this.notify();
    this.syncWithBackend();
  }

  public async fetchUserCart(): Promise<void> {
    if (!AuthService.isAuthenticated() || this.isSyncing) return;
    try {
      this.isSyncing = true;
      const res = await fetch('/api/user/cart', {
        credentials: 'include',
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.items)) {
          this.items = this.normalizeItems(data.items);
          localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(this.items));
          this.notify();
        }
      }
    } catch (err) {
      console.warn('Could not sync user cart from backend:', err);
    } finally {
      this.isSyncing = false;
    }
  }

  private async syncWithBackend() {
    if (!AuthService.isAuthenticated() || this.isSyncing) return;
    try {
      await fetch('/api/user/cart', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ items: this.items }),
      });
    } catch {
      // Silently retry on next action
    }
  }

  public subscribe(listener: CartListener): () => void {
    this.listeners.add(listener);
    listener(this.getItems(), this.appliedCoupon);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    const current = this.getItems();
    this.listeners.forEach((l) => l(current, this.appliedCoupon));
  }

  public getItems(): CartItem[] {
    return [...this.items];
  }

  public getItemCount(): number {
    return this.items.reduce((sum, item) => sum + item.quantity, 0);
  }

  public addItem(product: Product): boolean {
    if (this.hasItem(product.id)) return false;

    this.items.push({
      product,
      price: product.price,
      quantity: 1,
      addedAt: new Date().toISOString(),
    });
    this.saveToStorage();
    return true;
  }

  public removeItem(productId: string): void {
    this.items = this.items.filter((item) => item.product.id !== productId);
    this.saveToStorage();
  }

  public clearCart(): void {
    this.items = [];
    this.appliedCoupon = null;
    this.saveToStorage();
  }

  public applyCoupon(code: string): { success: boolean; message: string; coupon?: Coupon } {
    const coupon = ProductService.getCoupon(code);
    if (!coupon) {
      return { success: false, message: 'Invalid promotional code' };
    }
    const subtotal = this.getSubtotal();
    if (coupon.minSpend && subtotal < coupon.minSpend) {
      return {
        success: false,
        message: `This coupon requires a minimum subtotal of $${coupon.minSpend}.00`,
      };
    }
    this.appliedCoupon = coupon;
    this.saveToStorage();
    return {
      success: true,
      message: `Coupon "${coupon.code}" applied: ${coupon.discountPercent}% OFF!`,
      coupon,
    };
  }

  public removeCoupon(): void {
    this.appliedCoupon = null;
    this.saveToStorage();
  }

  public getAppliedCoupon(): Coupon | null {
    return this.appliedCoupon;
  }

  public getSubtotal(): number {
    return this.items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  }

  public getDiscount(): number {
    const subtotal = this.getSubtotal();
    if (!this.appliedCoupon) return 0;
    return Math.round((subtotal * (this.appliedCoupon.discountPercent / 100)) * 100) / 100;
  }

  public getTotals(): { subtotal: number; discount: number; tax: number; total: number } {
    const subtotal = this.getSubtotal();
    const discount = this.getDiscount();
    const tax = 0;
    const total = Math.max(0, subtotal - discount + tax);
    return {
      subtotal,
      discount,
      tax,
      total,
    };
  }

  public hasItem(productId: string): boolean {
    return this.items.some((item) => item.product.id === productId);
  }
}

export const CartService = new CartServiceImpl();
