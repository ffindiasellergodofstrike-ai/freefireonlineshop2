import express, { Request, Response, NextFunction } from 'express';
import path from 'path';
import crypto from 'crypto';
import { isIP } from 'node:net';
import { waitUntil } from '@vercel/functions';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import cors from 'cors';
import { z } from 'zod';
import { AuthServiceServer } from './auth';
import { FirebaseRtdb } from './firebaseRtdb';
import { AuditLogger, generateRequestId } from './audit';
import { SecureFileManager } from './secureFiles';
import { PRODUCTS, COUPONS } from '../src/data/products';
import { adminRouter } from './adminRoutes';
import { runServerSeed } from './seed';
import { mergeProductCatalog } from './productCatalog';
import { findPaidPurchase, isPaidOrderForProduct, matchesSabpaisaPaymentIdentity, matchesVerifiedSabpaisaPayment } from './paymentAccess';
import {
  buildEmailDownloadUrl,
  buildInvoiceDownloadUrl,
  buildInvoicePdf,
  createEmailDownloadToken,
  getPurchaseEmailLinkTtlMs,
  hashEmailDownloadToken,
  sendPurchaseConfirmationEmail,
  type PurchaseEmailLink,
} from './purchaseEmail';
import {
  buildSabpaisaCreatePaymentRequest,
  buildSabpaisaEnquiryRequest,
  getSabpaisaConfigFromEnv,
  isSabpaisaConfigured,
  isSabpaisaFailure,
  isSabpaisaSuccess,
  sanitizeFieldText,
  sanitizePhoneNumber,
  toSabpaisaAmountPaise,
  verifySabpaisaReturnSignature,
  verifySabpaisaWebhookSignature,
  type SabpaisaPaymentRecord,
} from './sabpaisa';

// Run initial seed on startup
runServerSeed().catch(err => console.warn('Startup seed error:', err));

const CRON_SECRET = process.env.CRON_SECRET || '';

const getConfiguredAppUrl = (): string => {
  if (process.env.APP_URL) {
    try {
      const configured = new URL(process.env.APP_URL);
      if (configured.protocol === 'https:' ||
          (process.env.NODE_ENV !== 'production' && configured.protocol === 'http:')) {
        return configured.origin;
      }
    } catch {
      // An invalid configured URL must never become a gateway callback.
    }
  }
  return 'https://www.ffdigital.shop';
};

const getHostUrl = (req: Request): string => {
  if (process.env.APP_URL || process.env.NODE_ENV === 'production') return getConfiguredAppUrl();
  const forwardedHost = req.headers['x-forwarded-host'];
  const host = Array.isArray(forwardedHost) ? forwardedHost[0] : (forwardedHost || req.headers.host);
  const proto = (req.headers['x-forwarded-proto'] as string) || (req.secure ? 'https' : 'http');
  if (host) {
    const cleanHost = String(host).split(',')[0].trim();
    return `${proto}://${cleanHost}`.replace(/\/+$/, '');
  }
  return getConfiguredAppUrl();
};

const getPaymentRequestIp = (req: Request): string => {
  // Vercel sets this header from the client connection and prevents spoofing.
  const forwarded = process.env.VERCEL
    ? req.headers['x-vercel-forwarded-for'] || req.headers['x-forwarded-for']
    : undefined;
  const candidate = String(Array.isArray(forwarded) ? forwarded[0] : forwarded || req.ip || '')
    .split(',')[0].trim();
  return isIP(candidate) ? candidate : '';
};

const getProductCatalog = async (): Promise<any[]> => {
  const databaseProducts = await FirebaseRtdb.getAllProducts();
  return mergeProductCatalog(PRODUCTS, databaseProducts);
};

export interface AuthenticatedRequest extends Request {
  userId?: string;
  userEmail?: string;
  username?: string;
}

export const app = express();

app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginEmbedderPolicy: false,
}));

app.use(cors({
  origin: (origin, callback) => {
    if (!origin || origin.replace(/\/+$/, '') === getConfiguredAppUrl()) {
      return callback(null, true);
    }
    if (process.env.NODE_ENV !== 'production') {
      try {
        const url = new URL(origin);
        if (url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname)) {
          return callback(null, true);
        }
      } catch {
        // Reject malformed origins.
      }
    }
    return callback(null, false);
  },
  credentials: true,
}));

app.use(cookieParser());
app.use(express.json({
  limit: '100kb',
  verify: (req, _res, buf) => {
    (req as any).rawBody = buf.toString('utf8');
  },
}));
app.use(express.urlencoded({ extended: true }));

// RTDB-backed Auth Rate Limiter
const authRateLimiter = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const ip = (req.ip || req.headers['x-forwarded-for'] as string || 'unknown').replace(/[\.\/]/g, '_');
    const now = Date.now();
    const windowMs = 15 * 60 * 1000;
    const maxAttempts = 20;

    const key = `rateLimits/${ip}`;
    const record = await FirebaseRtdb.get<{ count: number; resetTime: number }>(key);

    if (!record || now > record.resetTime) {
      await FirebaseRtdb.set(key, { count: 1, resetTime: now + windowMs });
      return next();
    }

    if (record.count >= maxAttempts) {
      return res.status(429).json({
        success: false,
        message: 'Too many authentication attempts. Please try again after 15 minutes.',
      });
    }

    record.count += 1;
    await FirebaseRtdb.set(key, record);
    next();
  } catch {
    // Do not permit unlimited login guesses when the shared limiter is down.
    res.status(503).json({ success: false, message: 'Authentication is temporarily unavailable.' });
  }
};

// Authentication Middleware via Opaque Session Cookie "sid"
const requireAuth = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  const sid = req.cookies?.sid;
  if (!sid) {
    return res.status(401).json({ success: false, message: 'Authentication session required.' });
  }

  const payload = await AuthServiceServer.verifyOpaqueSession(sid);
  if (!payload || !payload.userId) {
    res.clearCookie('sid', { path: '/' });
    return res.status(401).json({ success: false, message: 'Invalid or expired session. Please log in again.' });
  }

  req.userId = payload.userId;
  req.userEmail = payload.email;
  req.username = payload.username;
  next();
};

const requireAdmin = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  await requireAuth(req, res, async () => {
    try {
      const profile = await FirebaseRtdb.getUserProfile(req.userId!);
      if (!profile || profile.role !== 'admin') {
        return res.status(403).json({ success: false, message: 'Administrative privileges required for this action.' });
      }
      next();
    } catch {
      return res.status(403).json({ success: false, message: 'Administrative privileges required for this action.' });
    }
  });
};

// ============================================
// SYSTEM & HEALTH ENDPOINTS
// ============================================
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.get('/api/firebase-status', async (req: Request, res: Response) => {
  const status = await FirebaseRtdb.testConnection();
  res.json({
    status: 'ok',
    firebase: {
      connected: status.connected,
      mode: status.mode,
      ...(process.env.NODE_ENV !== 'production' ? { databaseUrl: status.url, error: status.error } : {}),
    },
  });
});

// Public Product API: static products and Admin/Firebase products are merged.
app.get('/api/products', async (req: Request, res: Response) => {
  try {
    res.json({ success: true, products: await getProductCatalog() });
  } catch {
    if (process.env.NODE_ENV === 'production') {
      return res.status(503).json({ success: false, message: 'Product catalog is temporarily unavailable.' });
    }
    res.json({ success: true, products: mergeProductCatalog(PRODUCTS, []) });
  }
});

app.get('/api/products/:slugOrId', async (req: Request, res: Response) => {
  try {
    const identifier = req.params.slugOrId.toLowerCase();
    const list = await getProductCatalog();
    const found = list.find((p: any) => p.id.toLowerCase() === identifier || p.slug.toLowerCase() === identifier);
    if (!found) {
      return res.status(404).json({ success: false, message: 'Product not found.' });
    }
    res.json({ success: true, product: found });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message || 'Failed to fetch product.' });
  }
});

app.post('/api/newsletter/subscribe', authRateLimiter, async (req: Request, res: Response) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ success: false, message: 'Enter a valid email address.' });
  }
  try {
    const key = crypto.createHash('sha256').update(email).digest('hex');
    const path = `newsletterSubscribers/${key}`;
    const existing = await FirebaseRtdb.get<any>(path);
    const now = new Date().toISOString();
    await FirebaseRtdb.set(path, {
      email, subscribedAt: existing?.subscribedAt || now, lastConsentAt: now, status: 'subscribed',
    });
    res.json({ success: true, message: 'Your subscription was saved.' });
  } catch {
    res.status(503).json({ success: false, message: 'Could not save your subscription. Please retry.' });
  }
});

// Mount Admin Router with requireAdmin
app.use('/api/admin', requireAdmin, adminRouter);

const getSessionCookieOptions = (req: Request, maxAge = 7 * 24 * 60 * 60 * 1000) => {
  const isHttps = process.env.NODE_ENV === 'production' || req.secure || req.headers['x-forwarded-proto'] === 'https';
  return {
    httpOnly: true,
    secure: isHttps,
    sameSite: (isHttps ? 'none' : 'lax') as 'none' | 'lax',
    ...(isHttps ? { partitioned: true } : {}),
    path: '/',
    maxAge,
  };
};

// ============================================
// AUTH ENDPOINTS (OPAQUE SESSIONS + COOKIES)
// ============================================
app.post('/api/auth/guest-checkout', authRateLimiter, async (req, res) => {
  try {
    const parsed = z.object({
      name: z.string().trim().min(2, 'Please enter your full name (at least 2 characters).').max(100),
      email: z.string().trim().email('Please enter a valid email address.').max(254),
      mobile: z.string().trim().min(10, 'Please enter a valid 10-digit Indian mobile number.').max(20),
    }).safeParse(req.body);

    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message || 'Please enter a valid name, email, and 10-digit mobile number.';
      return res.status(400).json({ success: false, message: firstIssue });
    }

    let existingUserId: string | undefined;
    const existingSid = req.cookies?.sid;
    if (existingSid) {
      const existingSession = await AuthServiceServer.verifyOpaqueSession(existingSid);
      if (existingSession?.userId) {
        existingUserId = existingSession.userId;
      }
    }

    const result = await AuthServiceServer.createOrUpdateGuestCustomer({
      name: parsed.data.name,
      email: parsed.data.email,
      mobile: parsed.data.mobile,
      existingUserId,
    });

    if (!result.success || !result.user) {
      return res.status(400).json(result);
    }

    const guestTtlMs = 90 * 24 * 60 * 60 * 1000; // 90 days
    const rawToken = await AuthServiceServer.createOpaqueSession(
      result.user.id,
      result.user.email,
      result.user.username,
      req.ip,
      req.headers['user-agent'],
      guestTtlMs
    );

    res.cookie('sid', rawToken, getSessionCookieOptions(req, guestTtlMs));
    res.json({ success: true, message: result.message, user: result.user });
  } catch {
    res.status(500).json({ success: false, message: 'Could not prepare checkout session. Please try again.' });
  }
});

app.post('/api/auth/register', authRateLimiter, async (req, res) => {
  try {
    const { mobile, email, password, confirmPassword, name } = req.body;
    const result = await AuthServiceServer.register({ mobile, email, password, confirmPassword, name });

    if (!result.success) {
      return res.status(400).json(result);
    }

    const rawToken = await AuthServiceServer.createOpaqueSession(
      result.user.id,
      result.user.email,
      result.user.username,
      req.ip,
      req.headers['user-agent']
    );

    res.cookie('sid', rawToken, getSessionCookieOptions(req));

    res.status(201).json({ success: true, message: result.message, user: result.user });
  } catch (err: any) {
    res.status(500).json({ success: false, message: 'Registration failed.' });
  }
});

app.post('/api/auth/login', authRateLimiter, async (req, res) => {
  try {
    const { identifier, password } = req.body;
    const result = await AuthServiceServer.login(identifier, password);

    if (!result.success) {
      return res.status(401).json(result);
    }

    const rawToken = await AuthServiceServer.createOpaqueSession(
      result.user.id,
      result.user.email,
      result.user.username,
      req.ip,
      req.headers['user-agent']
    );

    res.cookie('sid', rawToken, getSessionCookieOptions(req));

    res.json({ success: true, message: 'Login successful.', user: result.user });
  } catch (err: any) {
    res.status(500).json({ success: false, message: 'Invalid login credentials.' });
  }
});

app.post('/api/auth/forgot-password', authRateLimiter, async (req, res) => {
  try {
    const { email, mobile, newPassword, confirmNewPassword } = req.body;
    const result = await AuthServiceServer.resetPasswordWithEmailAndMobile({ email, mobile, newPassword, confirmNewPassword });
    res.status(result.success ? 200 : 400).json(result);
  } catch {
    res.status(503).json({ success: false, message: 'Password reset is temporarily unavailable.' });
  }
});

app.get('/api/auth/me', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const profile = await FirebaseRtdb.getUserProfile(req.userId!);
    if (!profile) {
      return res.status(404).json({ success: false, message: 'User profile not found.' });
    }
    res.json({ success: true, user: profile });
  } catch {
    res.status(500).json({ success: false, message: 'Failed to fetch profile.' });
  }
});

app.post('/api/auth/logout', async (req: AuthenticatedRequest, res) => {
  try {
    const sid = req.cookies?.sid;
    if (sid) {
      await AuthServiceServer.destroyOpaqueSession(sid);
    }
    res.clearCookie('sid', getSessionCookieOptions(req, 0));
    res.json({ success: true, message: 'Logged out successfully.' });
  } catch {
    res.clearCookie('sid', getSessionCookieOptions(req, 0));
    res.json({ success: true, message: 'Logged out successfully.' });
  }
});

// ============================================
// USER SYNC, CART, WISHLIST & ORDERS
// ============================================
app.get('/api/user/sync-all', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.userId!;
    const [profile, cart, wishlist, orders, downloads, settings] = await Promise.all([
      FirebaseRtdb.getUserProfile(userId),
      FirebaseRtdb.getUserCart(userId),
      FirebaseRtdb.getUserWishlist(userId),
      FirebaseRtdb.getUserOrders(userId),
      FirebaseRtdb.getUserDownloads(userId),
      FirebaseRtdb.getUserSettings(userId),
    ]);
    res.json({ success: true, data: { profile, cart, wishlist, orders, downloads, settings } });
  } catch {
    res.status(500).json({ success: false, message: 'Failed to sync user data.' });
  }
});

app.put('/api/user/profile', requireAuth, async (req: AuthenticatedRequest, res) => {
  const parsed = z.object({
    name: z.string().trim().min(2).max(100).optional(),
    company: z.string().trim().max(150).optional(),
    country: z.string().trim().min(2).max(100).optional(),
  }).strict().safeParse(req.body);
  if (!parsed.success || Object.keys(parsed.data || {}).length === 0) {
    return res.status(400).json({ success: false, message: 'Only name, company and country can be updated.' });
  }
  try {
    const profile = await FirebaseRtdb.getUserProfile(req.userId!);
    if (!profile) return res.status(404).json({ success: false, message: 'Account not found.' });
    const updatedAt = new Date().toISOString();
    await FirebaseRtdb.updateUserProfile(req.userId!, { ...parsed.data, updatedAt });
    res.json({ success: true, user: { ...profile, ...parsed.data, updatedAt } });
  } catch {
    res.status(503).json({ success: false, message: 'Could not save profile changes.' });
  }
});

function normalizeSavedCart(items: unknown) {
  if (!Array.isArray(items)) return [];
  const byProduct = new Map<string, any>();
  for (const item of items) {
    const id = item?.product?.id || item?.productId;
    if (typeof id !== 'string' || !id || byProduct.has(id)) continue;
    byProduct.set(id, { ...item, quantity: 1 });
  }
  return [...byProduct.values()];
}

app.get('/api/user/cart', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const items = normalizeSavedCart(await FirebaseRtdb.getUserCart(req.userId!));
    res.json({ success: true, items });
  } catch {
    res.status(500).json({ success: false, message: 'Failed to fetch cart.' });
  }
});

app.post('/api/user/cart', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const items = normalizeSavedCart(req.body.items);
    await FirebaseRtdb.setUserCart(req.userId!, items);
    res.json({ success: true, items });
  } catch {
    res.status(500).json({ success: false, message: 'Failed to save cart.' });
  }
});

app.get('/api/user/wishlist', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const items = await FirebaseRtdb.getUserWishlist(req.userId!);
    res.json({ success: true, items });
  } catch {
    res.status(500).json({ success: false, message: 'Failed to fetch wishlist.' });
  }
});

app.post('/api/user/wishlist', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { items } = req.body;
    await FirebaseRtdb.setUserWishlist(req.userId!, items || []);
    res.json({ success: true, items });
  } catch {
    res.status(500).json({ success: false, message: 'Failed to save wishlist.' });
  }
});

app.get('/api/user/orders', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const orders = await FirebaseRtdb.getUserOrders(req.userId!);
    res.json({ success: true, orders });
  } catch {
    res.status(500).json({ success: false, message: 'Failed to fetch orders.' });
  }
});

app.get('/api/user/downloads', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const downloads = await FirebaseRtdb.getUserDownloads(req.userId!);
    const checked = await Promise.all(downloads.map(async (download: any) => {
      if (!download?.orderId || !download?.productId) return null;
      const order = await FirebaseRtdb.getGlobalOrder(download.orderId);
      return isPaidOrderForProduct(order, req.userId!, download.productId) ? download : null;
    }));
    res.set('Cache-Control', 'private, no-store, max-age=0');
    res.json({ success: true, downloads: checked.filter(Boolean) });
  } catch {
    res.status(503).json({ success: false, message: 'Could not fetch downloads.' });
  }
});

app.get('/api/orders/:orderId', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const order = await FirebaseRtdb.getUserOrderById(req.userId!, req.params.orderId);
    if (!order) return res.status(404).json({ success: false, message: 'Order not found.' });
    res.set('Cache-Control', 'private, no-store, max-age=0');
    res.json({ success: true, order });
  } catch {
    res.status(500).json({ success: false, message: 'Failed to fetch order.' });
  }
});

app.get('/api/orders/:orderId/invoice', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const order = await FirebaseRtdb.getUserOrderById(req.userId!, req.params.orderId);
    if (!order) return res.status(404).send('Order not found.');
    if (String(order.paymentStatus).toUpperCase() !== 'PAID' ||
        order.paymentProvider !== 'SabPaisa' || !order.transactionId) {
      return res.status(403).send('A verified paid order is required for an invoice.');
    }
    const invoice = await buildInvoicePdf(order);
    const invoiceNumber = String(order.invoiceNumber || `INV-${order.id}`)
      .replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 80);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="invoice-${invoiceNumber}.pdf"`);
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    return res.status(200).send(invoice);
  } catch {
    return res.status(503).send('Invoice is temporarily unavailable.');
  }
});

// Secure Order Creation with strict validation
const handleOrderCreation = async (req: AuthenticatedRequest, res: Response) => {
  const requestId = generateRequestId();
  try {
    const userId = req.userId!;
    const { items, customer, discountCode, paymentMethod } = req.body;
    const buyerProfile = await FirebaseRtdb.getUserProfile(userId);
    const buyerEmail = String(buyerProfile?.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(buyerEmail)) {
      return res.status(400).json({ success: false, message: 'Add a valid email to your account before checkout.', requestId });
    }
    if (customer?.email && String(customer.email).trim().toLowerCase() !== buyerEmail) {
      return res.status(400).json({ success: false, message: 'Checkout email must match your account email.', requestId });
    }
    if (customer?.country && String(customer.country).trim().toLowerCase() !== 'india') {
      return res.status(400).json({ success: false, message: 'Only India is supported for this checkout.', requestId });
    }

    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, message: 'Cart items are required.', requestId });
    }

    let calculatedSubtotal = 0;
    const validatedItems: any[] = [];
    const orderedProductIds = new Set<string>();
    let primaryProductId = '';
    let primaryProductName = '';

    const productList = await getProductCatalog();

    for (const ci of items) {
      const rawId = ci?.productId || ci?.product?.id || ci?.id;
      const matchedProduct = productList.find((p: any) => p.id === rawId || p.slug === rawId);
      if (!matchedProduct) {
        return res.status(400).json({ success: false, message: `Unknown product ID: ${rawId}`, requestId });
      }

      const quantity = ci.quantity ?? 1;
      if ((quantity !== 1 && quantity !== '1') || orderedProductIds.has(matchedProduct.id)) {
        return res.status(400).json({ success: false, message: 'Each product can be ordered only once per order.', requestId });
      }
      orderedProductIds.add(matchedProduct.id);

      if (!primaryProductId) {
        primaryProductId = matchedProduct.id;
        primaryProductName = matchedProduct.title;
      }

      const serverPrice = matchedProduct.price;
      calculatedSubtotal += serverPrice;

      validatedItems.push({
        productId: matchedProduct.id,
        productTitle: matchedProduct.title,
        productSlug: matchedProduct.slug,
        productImage: matchedProduct.image,
        category: matchedProduct.categoryLabel || matchedProduct.category,
        productType: matchedProduct.productType || 'DOWNLOAD',
        price: serverPrice,
        quantity: 1,
        downloadUrl: `/api/downloads/${matchedProduct.id}`,
        fileSize: matchedProduct.fileSize || '12.4 MB',
        version: matchedProduct.version || 'v1.2.0',
        fileFormat: matchedProduct.fileFormat || 'ZIP',
        downloadStatus: 'UNAVAILABLE',
        downloadLimit: 10,
        downloadCount: 0,
        product: matchedProduct,
      });
    }

    let calculatedDiscount = 0;
    if (discountCode) {
      const coupon = COUPONS.find((c) => c.code.toUpperCase() === String(discountCode).toUpperCase());
      if (coupon) {
        const nowMs = Date.now();
        const isActive = coupon.active !== false;
        const isNotExpired = !coupon.expiresAt || new Date(coupon.expiresAt).getTime() > nowMs;
        const meetsMinSpend = !coupon.minSpend || calculatedSubtotal >= coupon.minSpend;

        if (isActive && isNotExpired && meetsMinSpend) {
          calculatedDiscount = Math.round((calculatedSubtotal * coupon.discountPercent) / 100);
        }
      }
    }

    const calculatedTotal = Math.max(0, calculatedSubtotal - calculatedDiscount);
    if (!Number.isFinite(calculatedTotal) || calculatedTotal <= 0) {
      return res.status(400).json({ success: false, message: 'Order total must be a positive amount.', requestId });
    }
    const todayStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const randomHex = crypto.randomBytes(9).toString('hex').toUpperCase();
    const orderId = `LN-${todayStr}-${randomHex}`;
    const now = new Date().toISOString();

    const newOrder = {
      id: orderId,
      orderId,
      orderNumber: orderId,
      userId,
      date: now.split('T')[0],
      createdAt: now,
      updatedAt: now,
      customerEmail: buyerEmail,
      customerName: customer?.fullName || 'Customer',
      productId: primaryProductId,
      productNameSnapshot: primaryProductName,
      status: 'PENDING',
      paymentStatus: 'PENDING',
      orderStatus: 'PENDING',
      deliveryStatus: 'PENDING',
      downloadStatus: 'UNAVAILABLE',
      amount: calculatedTotal,
      currency: 'INR',
      customer: {
        fullName: customer?.fullName || 'Customer',
        email: buyerEmail,
        phone: customer?.phone || '',
        company: customer?.company || '',
        country: 'India',
      },
      items: validatedItems,
      subtotal: calculatedSubtotal,
      discount: calculatedDiscount,
      discountCode: discountCode || '',
      tax: 0,
      total: calculatedTotal,
      paymentMethod: paymentMethod || 'Card / UPI Gateway',
      checkoutStartedAt: now,
      requestId,
    };

    await FirebaseRtdb.saveGlobalOrder(newOrder);

    await AuditLogger.log({
      requestId,
      userId,
      orderId,
      productId: primaryProductId,
      eventType: 'ORDER_CREATED',
      eventStatus: 'SUCCESS',
      source: 'API',
      metadata: { amount: calculatedTotal, currency: 'INR', itemsCount: validatedItems.length },
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });

    res.status(201).json({ success: true, order: newOrder, requestId });
  } catch (err: any) {
    res.status(500).json({ success: false, message: 'Failed to create order.', requestId });
  }
};

app.post('/api/orders/create', requireAuth, handleOrderCreation);
app.post('/api/user/orders', requireAuth, handleOrderCreation);

// ============================================
// SABPAISA PAYMENT GATEWAY
// ============================================
app.post('/api/payments/sabpaisa/initiate', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { orderId, agreeTerms } = req.body;
    const userId = req.userId!;
    const spConfig = getSabpaisaConfigFromEnv();

    if (!isSabpaisaConfigured(spConfig)) {
      return res.status(503).json({ success: false, message: 'SabPaisa payment gateway is not configured yet.' });
    }

    if (!orderId) {
      return res.status(400).json({ success: false, message: 'Order ID is required.' });
    }

    if (agreeTerms !== true) {
      return res.status(400).json({ success: false, message: 'You must accept the terms before starting payment.' });
    }

    const order = await FirebaseRtdb.getUserOrderById(userId, orderId);
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found.' });
    }
    if (String(order.customer?.country || '').trim().toLowerCase() !== 'india') {
      return res.status(400).json({ success: false, message: 'Only India is supported for this checkout.' });
    }

    if (String(order.paymentStatus).toUpperCase() === 'PAID' ||
        ['REFUNDED', 'REVOKED', 'CANCELLED'].includes(String(order.status).toUpperCase()) ||
        order.deliveryStatus === 'REVOKED') {
      return res.status(400).json({ success: false, message: 'This order cannot be paid again.' });
    }

    if (order.sabpaisaClientTxnId || order.transactionId) {
      return res.status(409).json({
        success: false,
        message: 'Payment was already started for this order. Verify its status before starting a new checkout.',
      });
    }

    const rawPhone = order.customer?.phone || order.customerPhone || '';
    const phone = sanitizePhoneNumber(rawPhone);
    if (!phone || phone.length !== 10) {
      return res.status(400).json({ success: false, message: 'Valid 10-digit mobile number is required for payment.' });
    }

    const amountObj = toSabpaisaAmountPaise(order.total ?? order.amount ?? 0);
    if (!amountObj.valid) {
      return res.status(400).json({ success: false, message: 'Invalid order amount. Amount must be a positive number.' });
    }
    const amountPaise = amountObj.paise;

    const clientTxnId = `${order.orderNumber || 'ORD'}_${Date.now()}`.replace(/[^a-zA-Z0-9_-]/g, '').substring(0, 35);
    const rawName = order.customer?.fullName || order.customerName || 'Customer';
    const payerName = sanitizeFieldText(String(rawName), 60, 'Customer');

    const email = String(order.customer?.email || order.customerEmail || req.userEmail || '').trim().toLowerCase();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!email || !emailRegex.test(email)) {
      return res.status(400).json({ success: false, message: 'A valid customer email is required for payment.' });
    }

    const initiatedAt = new Date().toISOString();
    const buyerIp = getPaymentRequestIp(req);
    const baseAppUrl = getHostUrl(req);
    const returnUrl = `${baseAppUrl}/api/payments/sabpaisa/callback`;

    const spReq = buildSabpaisaCreatePaymentRequest({
      payerName,
      payerEmail: email,
      payerMobile: phone,
      merchantTxnId: clientTxnId,
      amountPaise,
      returnUrl,
      config: spConfig,
    });

    let spRes: globalThis.Response;
    try {
      spRes = await fetch(spReq.url, {
        method: 'POST',
        headers: spReq.headers,
        body: JSON.stringify(spReq.body),
        signal: AbortSignal.timeout(12000),
      });
    } catch {
      return res.status(502).json({
        success: false,
        message: 'Could not reach SabPaisa payment gateway. Please try again.',
      });
    }

    let spJson: any = null;
    try {
      spJson = await spRes.json();
    } catch {
      spJson = null;
    }

    const rawCheckoutUrl = String(
      spJson?.checkoutUrl ||
      spJson?.data?.checkoutUrl ||
      spJson?.paymentUrl ||
      spJson?.data?.paymentUrl ||
      '',
    ).trim();
    const paymentId = String(
      spJson?.paymentId ||
      spJson?.data?.paymentId ||
      spJson?.transaction_id ||
      spJson?.data?.transaction_id ||
      '',
    ).trim();

    const sessionSecret = typeof spJson?.clientSecret === 'string' ? spJson.clientSecret.trim() :
      typeof spJson?.data?.clientSecret === 'string' ? spJson.data.clientSecret.trim() : '';
    let validatedCheckoutUrl = '';
    if (rawCheckoutUrl) {
      try {
        const parsed = new URL(rawCheckoutUrl);
        const checkoutHost = parsed.hostname.toLowerCase();
        if (parsed.protocol === 'https:' && !parsed.username && !parsed.password &&
            (checkoutHost === 'sabpaisa.in' || checkoutHost.endsWith('.sabpaisa.in'))) {
          if (sessionSecret) parsed.searchParams.set('clientSecret', sessionSecret);
          if (parsed.searchParams.get('clientSecret')?.trim()) {
            validatedCheckoutUrl = parsed.toString();
          }
        }
      } catch {
        validatedCheckoutUrl = '';
      }
    }

    if (!spRes.ok || !validatedCheckoutUrl) {
      return res.status(502).json({
        success: false,
        message: 'SabPaisa did not return a valid checkout session. Please try again.',
      });
    }

    order.customer = { ...order.customer, country: 'India' };
    order.paymentInitiatedAt = initiatedAt;
    order.paymentInitiationIp = buyerIp || null;
    order.termsAccepted = true;
    order.termsAcceptedAt = initiatedAt;
    order.termsAcceptedPolicies = ['terms', 'refund', 'privacy'];
    order.termsDocumentUrl = `${baseAppUrl}/terms`;
    order.transactionId = clientTxnId;
    order.sabpaisaClientTxnId = clientTxnId;
    if (paymentId) order.sabpaisaPaymentId = paymentId;
    order.paymentProvider = 'SabPaisa';
    order.status = 'PENDING_PAYMENT';
    order.paymentStatus = 'PENDING';
    await FirebaseRtdb.saveGlobalOrder(order);

    await AuditLogger.log({
      requestId: generateRequestId(),
      userId,
      orderId: order.id,
      eventType: 'SABPAISA_INITIATED',
      eventStatus: 'PENDING',
      source: 'API',
      metadata: {
        clientTxnId,
        paymentId: paymentId || undefined,
        amountPaise,
        environment: spConfig.env,
      },
      ip: buyerIp || req.ip,
      userAgent: req.headers['user-agent'],
    }).catch(() => undefined);

    res.set('Cache-Control', 'private, no-store');
    return res.json({
      success: true,
      checkoutUrl: validatedCheckoutUrl,
      paymentId: paymentId || undefined,
      environment: spConfig.env,
      orderId: order.id,
      clientTxnId,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: 'SabPaisa payment initiation failed.' });
  }
});

const fulfillPaidOrder = async (order: any): Promise<void> => {
  if (String(order.paymentStatus).toUpperCase() !== 'PAID' || !order.userId ||
      !Array.isArray(order.items) || !order.items.length ||
      ['REFUNDED', 'REVOKED', 'CANCELLED'].includes(String(order.status).toUpperCase()) ||
      order.deliveryStatus === 'REVOKED') return;

  const purchases = await FirebaseRtdb.getUserPurchases(order.userId);
  const downloads = await FirebaseRtdb.getUserDownloads(order.userId);
  const now = new Date().toISOString();
  for (const item of order.items) {
    const purchaseId = `pur_${order.id}_${item.productId}`;
    const downloadId = `dl_${order.id}_${item.productId}`;
    if (!purchases.some((purchase: any) => purchase.purchaseId === purchaseId && purchase.accessStatus === 'active')) {
      await FirebaseRtdb.savePurchase(order.userId, purchaseId, {
        purchaseId, userId: order.userId, orderId: order.id,
        productId: item.productId, productTitle: item.productTitle,
        purchasedAt: order.paymentVerifiedAt || now, deliveredAt: now,
        invoiceNumber: order.invoiceNumber,
        accessStatus: 'active', downloadLimit: 10, downloadCount: 0,
      });
    }
    if (!downloads.some((download: any) => download.downloadId === downloadId)) {
      await FirebaseRtdb.saveUserDownload(order.userId, downloadId, {
        id: downloadId, downloadId, orderId: order.id,
        productId: item.productId, productTitle: item.productTitle,
        status: 'AVAILABLE', createdAt: now, deliveredAt: now,
        downloadUrl: item.downloadUrl, fileSize: item.fileSize, fileFormat: item.fileFormat,
      });
    }
  }

  order.fulfillmentStatus = 'READY';
  order.fulfilledAt = order.fulfilledAt || now;
  order.deliveredAt = order.deliveredAt || now;
  order.deliveryStatus = 'DELIVERED';
  order.downloadStatus = 'AVAILABLE';
  order.items = order.items.map((item: any) => ({ ...item, downloadStatus: 'AVAILABLE' }));
  await FirebaseRtdb.saveGlobalOrder(order);
};

const createPurchaseEmailLinks = async (order: any): Promise<PurchaseEmailLink[]> => {
  const createdAt = Date.now();
  const expiresAt = createdAt + getPurchaseEmailLinkTtlMs();
  const links: PurchaseEmailLink[] = [];
  const linkedProductIds = new Set<string>();

  for (const item of order.items || []) {
    if (!item.productId || linkedProductIds.has(item.productId)) continue;
    linkedProductIds.add(item.productId);

    const rawToken = createEmailDownloadToken();
    const tokenHash = hashEmailDownloadToken(rawToken);
    const purchaseId = `pur_${order.id}_${item.productId}`;

    await FirebaseRtdb.set(`emailDownloadTokens/${tokenHash}`, {
      tokenHash,
      userId: order.userId,
      orderId: order.id,
      purchaseId,
      productId: item.productId,
      productTitle: item.productTitle || item.productId || 'Digital Product',
      createdAt,
      expiresAt,
      used: false,
    });

    links.push({
      productId: item.productId,
      productTitle: item.productTitle || item.productId || 'Digital Product',
      downloadUrl: buildEmailDownloadUrl(rawToken),
      expiresAt,
    });
  }

  return links;
};

const createPurchaseInvoiceLink = async (order: any): Promise<string> => {
  const rawToken = createEmailDownloadToken();
  const tokenHash = hashEmailDownloadToken(rawToken);
  const createdAt = Date.now();

  await FirebaseRtdb.set(`invoiceDownloadTokens/${tokenHash}`, {
    tokenHash,
    userId: order.userId,
    orderId: order.id,
    createdAt,
    expiresAt: createdAt + getPurchaseEmailLinkTtlMs(),
    downloadCount: 0,
    downloadLimit: 10,
  });

  return buildInvoiceDownloadUrl(rawToken);
};

const sendPurchaseEmailSafely = async (order: any): Promise<void> => {
  if (order.emailDelivery?.status === 'sent') return;
  if (order.deliveryStatus !== 'DELIVERED' || !order.fulfilledAt) return;

  const attemptedAt = new Date().toISOString();
  const previousAttempts = Number(order.emailDelivery?.attempts || 0);

  try {
    if (!process.env.RESEND_API_KEY?.trim() || !process.env.RESEND_FROM_EMAIL?.trim()) {
      order.emailDelivery = {
        status: 'not_configured',
        attempts: previousAttempts,
        lastAttemptAt: attemptedAt,
        message: 'Resend is not configured.',
      };
      await FirebaseRtdb.saveGlobalOrder(order);
      return;
    }

    if (!String(order.customer?.email || order.customerEmail || '').trim()) {
      order.emailDelivery = {
        status: 'failed',
        attempts: previousAttempts,
        lastAttemptAt: attemptedAt,
        message: 'The order does not contain a customer email address.',
      };
      await FirebaseRtdb.saveGlobalOrder(order);
      return;
    }

    const links = await createPurchaseEmailLinks(order);
    const invoiceUrl = await createPurchaseInvoiceLink(order);
    const result = await sendPurchaseConfirmationEmail(order, links, { invoiceUrl });
    order.emailDelivery = {
      status: result.status,
      attempts: previousAttempts + 1,
      lastAttemptAt: attemptedAt,
      ...(result.status === 'sent' ? { sentAt: attemptedAt, emailId: result.emailId } : {}),
      ...(result.reason ? { message: result.reason.slice(0, 240) } : {}),
    };
    await FirebaseRtdb.saveGlobalOrder(order);
  } catch (error: any) {
    // Payment and entitlement delivery must remain successful even if the
    // transactional email provider is temporarily unavailable.
    order.emailDelivery = {
      status: 'failed',
      attempts: previousAttempts + 1,
      lastAttemptAt: attemptedAt,
      message: String(error?.message || 'Purchase email delivery failed.').slice(0, 240),
    };
    try {
      await FirebaseRtdb.saveGlobalOrder(order);
    } catch {
      // The payment callback must not be converted into a failure here.
    }
  }
};

type PaymentSyncResult = { success: boolean; status?: string; message?: string; orderId?: string; retryable?: boolean };

// An encrypted callback, encrypted webhook, and status enquiry lookup all
// complete the same order through this path. The latest Firebase copy decides
// whether fulfillment is new or a retry of an already paid order.
async function completeVerifiedSabpaisaOrder(
  orderId: string,
  sabpaisaTxnId: string,
  source: string,
  bankTxnId?: string,
): Promise<PaymentSyncResult> {
  const order = await FirebaseRtdb.getGlobalOrder(orderId);
  if (!order) return { success: false, message: 'Order not found.' };
  if (['REFUNDED', 'REVOKED', 'CANCELLED'].includes(String(order.status).toUpperCase()) ||
      order.deliveryStatus === 'REVOKED') {
    return { success: false, status: 'REVOKED', orderId, message: 'Order access has been revoked.' };
  }

  if (String(order.paymentStatus).toUpperCase() === 'PAID') {
    if (order.paymentProvider !== 'SabPaisa' || !order.transactionId) {
      return { success: false, status: 'PENDING', orderId, message: 'Payment must be verified with SabPaisa.' };
    }
    const needsInvoiceMetadata = !order.invoiceNumber || !order.paymentVerifiedAt;
    order.invoiceNumber ||= `INV-${order.id}`;
    order.paymentVerifiedAt ||= order.updatedAt || new Date().toISOString();
    if (needsInvoiceMetadata) await FirebaseRtdb.saveGlobalOrder(order);
  } else {
    const now = new Date().toISOString();
    order.status = 'PAID';
    order.paymentStatus = 'PAID';
    order.orderStatus = 'PAID';
    order.deliveryStatus = 'PENDING';
    order.downloadStatus = 'UNAVAILABLE';
    order.paymentVerifiedAt = now;
    order.invoiceNumber ||= `INV-${order.id}`;
    order.transactionId = sabpaisaTxnId;
    order.sabpaisaTxnId = sabpaisaTxnId;
    if (bankTxnId && bankTxnId !== 'null') order.sabpaisaBankTxnId = bankTxnId;
    order.paymentId = sabpaisaTxnId;
    order.paymentProvider = 'SabPaisa';
    order.updatedAt = now;
    await FirebaseRtdb.saveGlobalOrder(order);
    try {
      await AuditLogger.log({
        requestId: generateRequestId(), userId: order.userId, orderId: order.id,
        eventType: 'SABPAISA_VERIFICATION_SUCCESS', eventStatus: 'SUCCESS', source,
        metadata: { sabpaisaTxnId, amount: Number(order.total).toFixed(2) },
      });
    } catch (error) {
      console.error('Payment audit log needs repair:', order.id, error);
    }
  }

  try {
    await fulfillPaidOrder(order);
    await sendPurchaseEmailSafely(order);
  } catch (error) {
    console.error('Paid order fulfillment needs retry:', order.id, error);
  }
  return { success: true, status: 'PAID', orderId: order.id,
    message: order.deliveryStatus === 'DELIVERED' ? 'Payment confirmed.' : 'Payment confirmed. Delivery is still being prepared.' };
}

// Automatic server-to-server verification via SabPaisa PG 3.0 Status Enquiry API
async function verifyAndSyncSabpaisaOrder(
  orderIdOrTxnId: string,
  source = 'SABPAISA_RECONCILE',
): Promise<PaymentSyncResult> {
  const spConfig = getSabpaisaConfigFromEnv();
  if (!isSabpaisaConfigured(spConfig)) {
    return { success: false, message: 'SabPaisa payment gateway is not configured yet.' };
  }

  const globalOrder = await FirebaseRtdb.getGlobalOrder(orderIdOrTxnId);
  if (!globalOrder) {
    return { success: false, message: 'Order not found' };
  }

  if (['REFUNDED', 'REVOKED', 'CANCELLED'].includes(String(globalOrder.status).toUpperCase()) ||
      globalOrder.deliveryStatus === 'REVOKED') {
    return { success: false, status: 'REVOKED', orderId: globalOrder.id, message: 'Order access has been revoked.' };
  }

  if (String(globalOrder.paymentStatus).toUpperCase() === 'PAID') {
    return completeVerifiedSabpaisaOrder(globalOrder.id, globalOrder.transactionId, source);
  }

  const merchantTxnId = globalOrder.sabpaisaClientTxnId || globalOrder.transactionId || globalOrder.orderNumber || globalOrder.id;
  const expectedAmount = toSabpaisaAmountPaise(globalOrder.total ?? globalOrder.amount ?? 0);
  const enqReq = buildSabpaisaEnquiryRequest({
    merchantTxnId,
    amountPaise: expectedAmount.valid ? expectedAmount.paise : undefined,
    config: spConfig,
  });

  let verifyRes: globalThis.Response;
  try {
    verifyRes = await fetch(enqReq.url, {
      method: 'POST',
      headers: enqReq.headers,
      body: JSON.stringify(enqReq.body),
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    return { success: false, status: 'PENDING', orderId: globalOrder.id, retryable: true, message: 'Payment gateway verification is unavailable. Please retry.' };
  }

  if (!verifyRes.ok) {
    return { success: false, status: 'PENDING', orderId: globalOrder.id, retryable: true, message: 'Payment gateway verification is unavailable. Please retry.' };
  }

  let verifyData: any;
  try {
    verifyData = await verifyRes.json();
  } catch {
    return { success: false, status: 'PENDING', orderId: globalOrder.id, retryable: true, message: 'Payment gateway response could not be verified. Please retry.' };
  }

  const data = verifyData?.data && typeof verifyData.data === 'object' ? verifyData.data : verifyData;
  if (!data || typeof data !== 'object') {
    return { success: false, status: 'PENDING', orderId: globalOrder.id, message: 'Payment has not been verified for this order.' };
  }

  // Enquiry returns paidAmount/requestAmount in rupees and amountPaise in paise.
  const gatewayStatus = String(data.status || '').trim().toUpperCase();
  const terminalFailure = ['FAILED','FAILURE','EXPIRED','TIMEOUT','ABORTED','CANCELLED','USER_CANCELLED'].includes(gatewayStatus);
  const requestedPaise = data.amountPaise ?? data.amount;
  const requestedRupees = data.requestAmount ?? data.request_amount;
  const paidRupees = data.paidAmount ?? data.paid_amount;
  const amountValue = terminalFailure
    ? (requestedPaise ?? requestedRupees)
    : paidRupees;
  const amountUnit = terminalFailure && requestedPaise !== undefined ? 'paise' : 'rupees';
  if (data.currency && String(data.currency).toUpperCase() !== 'INR') {
    return { success: false, status: 'PENDING', orderId: globalOrder.id, message: 'Payment currency could not be verified.' };
  }
  const payment: SabpaisaPaymentRecord = {
    merchantTxnId: String(data.merchantTxnId || data.merchant_txn_id || '').trim(),
    paymentId: String(data.paymentId || data.txn_id || data.transaction_id || '').trim() || undefined,
    txnId: String(data.txnId || data.txn_id || data.transaction_id || data.paymentId || '').trim() || undefined,
    bankTxnId: String(data.bankTxnId || data.bank_txn_id || '').trim() || undefined,
    status: String(data.status || verifyData?.status || '').trim(),
    statusCode: String(data.statusCode || verifyData?.statusCode || '').trim() || undefined,
    amountValue,
    amountUnit: amountUnit as 'paise' | 'rupees',
    paymentMode: String(data.paymentMode || data.payment_mode || '').trim() || undefined,
  };

  if (!matchesSabpaisaPaymentIdentity(payment, globalOrder)) {
    return { success: false, status: 'PENDING', orderId: globalOrder.id, message: 'Payment has not been verified for this order.' };
  }

  if (isSabpaisaFailure(payment)) {
    const latestOrder = await FirebaseRtdb.getGlobalOrder(globalOrder.id);
    if (latestOrder?.paymentStatus === 'PAID' && latestOrder.paymentProvider === 'SabPaisa' && latestOrder.transactionId) {
      return verifyAndSyncSabpaisaOrder(globalOrder.id, source);
    }
    const status = gatewayStatus === 'EXPIRED' || gatewayStatus === 'TIMEOUT' ? 'EXPIRED' : 'FAILED';
    return { success: false, status, orderId: globalOrder.id, message: status === 'EXPIRED' ? 'The payment session has expired.' : 'SabPaisa reported an unsuccessful payment.' };
  }

  if (!matchesVerifiedSabpaisaPayment(payment, globalOrder)) {
    return { success: false, status: 'PENDING', orderId: globalOrder.id, message: 'Payment is still pending at SabPaisa.' };
  }

  return completeVerifiedSabpaisaOrder(
    globalOrder.id,
    payment.txnId || payment.paymentId || merchantTxnId,
    source,
    payment.bankTxnId,
  );
}

const recordPaymentNotification = async (
  req: Request,
  order: any,
  record: SabpaisaPaymentRecord,
  source: 'SABPAISA_CALLBACK' | 'SABPAISA_WEBHOOK',
) => {
  try {
    await AuditLogger.log({
      requestId: generateRequestId(),
      userId: order.userId,
      orderId: order.id,
      eventType: source === 'SABPAISA_WEBHOOK' ? 'WEBHOOK_RECEIVED' : 'SABPAISA_CALLBACK_RECEIVED',
      eventStatus: 'PENDING',
      source,
      metadata: {
        clientTxnId: record.merchantTxnId,
        sabpaisaTxnId: record.txnId || record.paymentId,
        statusCode: record.statusCode,
        gatewayStatus: String(record.status || record.event || '').slice(0, 40),
      },
      ip: getPaymentRequestIp(req),
      userAgent: req.headers['user-agent'],
    });
  } catch (error) {
    console.error('Payment notification audit could not be saved:', order.id, error);
  }
};

// SabPaisa PG 3.0 Browser Return Callback (GET query params from SabPaisa returnUrl)
const handleSabpaisaCallback = async (req: Request, res: Response) => {
  res.set('Cache-Control', 'private, no-store');
  res.set('Referrer-Policy', 'no-referrer');
  let verifiedOrderId: string | undefined;
  const redirect = (status: string, orderId?: string) => res.redirect(303,
    `${getConfiguredAppUrl()}/checkout?status=${status}${orderId ? '&orderId=' + encodeURIComponent(orderId) : ''}`);
  try {
    const spConfig = getSabpaisaConfigFromEnv();
    if (!isSabpaisaConfigured(spConfig)) return redirect('unknown');
    const rawParams = { ...(req.query || {}), ...(req.body && typeof req.body === 'object' ? req.body : {}) };
    const merchantTxnId = typeof rawParams.merchant_txn_id === 'string' ? rawParams.merchant_txn_id.trim() : '';
    if (!/^[A-Za-z0-9_-]{1,100}$/.test(merchantTxnId)) return redirect('unknown');
    const signatureValid = verifySabpaisaReturnSignature(rawParams, spConfig.secretKey);
    const globalOrder = await FirebaseRtdb.getGlobalOrder(merchantTxnId);
    if (!globalOrder || globalOrder.sabpaisaClientTxnId !== merchantTxnId) return redirect('unknown');
    // A mismatched or missing signature never authorizes callback data. An existing
    // owning browser session may independently reconcile its saved order instead.
    if (!signatureValid) {
      const sid = req.cookies?.sid;
      const session = sid ? await AuthServiceServer.verifyOpaqueSession(sid) : null;
      if (!session || session.userId !== globalOrder.userId) return redirect('unknown');
    }
    verifiedOrderId = globalOrder.id;
    if (signatureValid) {
      const status = String(rawParams.status || '').toUpperCase();
      const returnRecord: SabpaisaPaymentRecord = {
        merchantTxnId,
        txnId: String(rawParams.transaction_id || ''),
        status,
        amountValue: status === 'SUCCESS' ? rawParams.paid_amount : rawParams.amount,
        amountUnit: 'rupees',
      };
      if (matchesSabpaisaPaymentIdentity(returnRecord, globalOrder)) {
        await recordPaymentNotification(req, globalOrder, returnRecord, 'SABPAISA_CALLBACK');
      }
    }
    // Never mark paid or failed solely from browser parameters, even if signed.
    // Enquiry or independently authenticated webhooks supply the final state.
    const result = await verifyAndSyncSabpaisaOrder(globalOrder.id, 'SABPAISA_CALLBACK');
    const status = result.success && result.status === 'PAID' ? 'success'
      : result.status === 'EXPIRED' ? 'expired'
      : result.status === 'FAILED' || result.status === 'REVOKED' ? 'failed' : 'pending';
    return redirect(status, globalOrder.id);
  } catch {
    console.warn('SabPaisa browser return could not be reconciled.');
    return verifiedOrderId ? redirect('pending', verifiedOrderId) : redirect('unknown');
  }
};

app.post('/api/payments/sabpaisa/callback', handleSabpaisaCallback);
app.get('/api/payments/sabpaisa/callback', handleSabpaisaCallback);

// Server-to-Server SabPaisa PG 3.0 Webhook Notification
app.post('/api/payments/sabpaisa/webhook', async (req: Request, res: Response) => {
  res.set('Cache-Control', 'no-store');
  try {
    const spConfig = getSabpaisaConfigFromEnv();
    if (!isSabpaisaConfigured(spConfig)) {
      return res.status(503).json({ success: false, message: 'Payment gateway is not configured.' });
    }

    const sigCheck = verifySabpaisaWebhookSignature({
      signatureHeader: req.header('x-sabpaisa-signature'),
      rawBody: typeof (req as any).rawBody === 'string' ? (req as any).rawBody : JSON.stringify(req.body ?? {}),
      webhookSecret: spConfig.webhookSecret,
    });
    if (!sigCheck.valid) {
      return res.status(401).json({ success: false, message: 'Invalid webhook signature.' });
    }

    const payload = req.body && typeof req.body === 'object' ? req.body : {};
    const merchantTxnId = String(payload.merchant_txn_id || payload.merchantTxnId || '').trim();
    if (!merchantTxnId) {
      return res.status(400).json({ success: false, message: 'Invalid payment notification.' });
    }

    const order = await FirebaseRtdb.getGlobalOrder(merchantTxnId);
    const record: SabpaisaPaymentRecord = {
      merchantTxnId,
      paymentId: String(payload.txn_id || payload.transaction_id || payload.paymentId || '').trim() || undefined,
      txnId: String(payload.txn_id || payload.transaction_id || payload.paymentId || '').trim() || undefined,
      bankTxnId: String(payload.bank_txn_id || payload.bankTxnId || '').trim() || undefined,
      event: String(payload.event || '').trim() || undefined,
      status: String(payload.status || '').trim() || undefined,
      statusCode: String(payload.statusCode || payload.status_code || '').trim() || undefined,
      amountValue: isSabpaisaFailure({ status: String(payload.status || ''), event: String(payload.event || '') })
        ? (payload.request_amount ?? payload.requestAmount ?? payload.amount)
        : (payload.paid_amount ?? payload.paidAmount),
      amountUnit: (payload.paid_amount !== undefined || payload.request_amount !== undefined || payload.paidAmount !== undefined || payload.requestAmount !== undefined) ? 'rupees' : 'paise',
      paymentMode: String(payload.payment_mode || payload.paymentMode || '').trim() || undefined,
    };

    if (!matchesSabpaisaPaymentIdentity(record, order)) {
      return res.status(400).json({ success: false, message: 'Payment notification does not match an order.' });
    }

    await recordPaymentNotification(req, order, record, 'SABPAISA_WEBHOOK');

    let result: PaymentSyncResult;
    if (isSabpaisaSuccess(record)) {
      result = await completeVerifiedSabpaisaOrder(
        order.id,
        record.txnId || record.paymentId || merchantTxnId,
        'SABPAISA_WEBHOOK',
        record.bankTxnId,
      );
    } else if (isSabpaisaFailure(record)) {
      const latest = await FirebaseRtdb.getGlobalOrder(order.id);
      if (latest?.paymentStatus === 'PAID' && latest.paymentProvider === 'SabPaisa' && latest.transactionId) {
        result = await completeVerifiedSabpaisaOrder(order.id, latest.transactionId, 'SABPAISA_WEBHOOK');
      } else {
        result = { success: false, status: 'FAILED', orderId: order.id, message: 'SabPaisa reported that this payment failed.' };
      }
    } else {
      result = await verifyAndSyncSabpaisaOrder(order.id, 'SABPAISA_WEBHOOK');
    }

    if (result.retryable) {
      return res.status(503).json({ success: false, status: 'PENDING' });
    }
    return res.json({ success: true, status: result.status || 'PENDING' });
  } catch (error) {
    console.error('SabPaisa webhook processing failed:', error);
    return res.status(503).json({ success: false, message: 'Payment notification could not be processed.' });
  }
});

// Reconcile Safety Net endpoint (Admin, owning user, or CRON_SECRET header)
app.post('/api/payments/sabpaisa/reconcile/:orderId', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orderId = req.params.orderId;
    const cronHeader = req.headers['x-cron-secret'] || req.headers['authorization']?.replace('Bearer ', '');
    const isCron = cronHeader && CRON_SECRET && cronHeader === CRON_SECRET;

    if (!isCron) {
      const sid = req.cookies?.sid;
      if (!sid) {
        return res.status(401).json({ success: false, message: 'Authentication required.' });
      }
      const payload = await AuthServiceServer.verifyOpaqueSession(sid);
      if (!payload || !payload.userId) {
        return res.status(401).json({ success: false, message: 'Invalid session.' });
      }
      const order = await FirebaseRtdb.getGlobalOrder(orderId);
      if (!order) {
        return res.status(404).json({ success: false, message: 'Order not found.' });
      }
      const profile = await FirebaseRtdb.getUserProfile(payload.userId);
      const isAdmin = profile && profile.role === 'admin';
      if (!isAdmin && order.userId !== payload.userId) {
        return res.status(403).json({ success: false, message: 'Access denied.' });
      }
    }

    const result = await verifyAndSyncSabpaisaOrder(orderId);
    res.set('Cache-Control', 'private, no-store, max-age=0');
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message || 'Reconciliation failed.' });
  }
});

// Vercel Cron invokes GET with Authorization: Bearer <CRON_SECRET>.
const reconcileCron = async (req: Request, res: Response) => {
  try {
    const cronHeader = req.headers['x-cron-secret'] || req.headers['authorization']?.replace('Bearer ', '');
    if (!CRON_SECRET || cronHeader !== CRON_SECRET) {
      return res.status(403).json({ success: false, message: 'Unauthorized cron request.' });
    }

    const allOrders = await FirebaseRtdb.getAllGlobalOrders();
    const tenMinsAgo = Date.now() - 10 * 60 * 1000;
    const reconciliationOrders = allOrders.filter((order) => {
      const paymentStatus = String(order.paymentStatus).toUpperCase();
      const isStuckPayment = Boolean(order.sabpaisaClientTxnId) && (
        order.status === 'PENDING_PAYMENT' || paymentStatus === 'PENDING'
      ) && new Date(order.updatedAt || order.createdAt || order.date || 0).getTime() < tenMinsAgo;
      const lastEmailAttempt = new Date(order.emailDelivery?.lastAttemptAt || 0).getTime();
      const needsEmailRetry = (
        paymentStatus === 'PAID' &&
        (order.emailDelivery?.status !== 'sent' || !order.fulfilledAt || !order.deliveredAt) &&
        lastEmailAttempt < tenMinsAgo
      );
      return isStuckPayment || needsEmailRetry;
    }).slice(0, 20);

    const results = [];
    for (const ord of reconciliationOrders) {
      const resSync = await verifyAndSyncSabpaisaOrder(ord.id);
      results.push({ orderId: ord.id, ...resSync });
    }

    res.json({ success: true, reconciledCount: results.length, results });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message || 'Cron reconciliation failed.' });
  }
};
app.get('/api/payments/sabpaisa/reconcile-cron', reconcileCron);
app.post('/api/payments/sabpaisa/reconcile-cron', reconcileCron);

// ============================================
// SECURE DOWNLOAD TOKENS & STREAMING (RTDB ONLY)
// ============================================
app.post('/api/downloads/:productId/token', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.userId!;
    const productId = req.params.productId;
    const requestedOrderId = typeof req.body?.orderId === 'string' ? req.body.orderId : undefined;
    const purchase = await findPaidPurchase(userId, productId, undefined, requestedOrderId);

    if (!purchase) {
      return res.status(403).json({ success: false, message: 'Active purchase access not found for this product.' });
    }

    if (purchase.downloadCount >= (purchase.downloadLimit || 10)) {
      return res.status(403).json({ success: false, message: 'Download limit has been reached for this purchase.' });
    }

    const tokenId = `DL-TOK-${crypto.randomBytes(24).toString('base64url')}`;
    const expiresAt = Date.now() + 15 * 60 * 1000; // 15 mins

    const tokenData = {
      tokenId,
      userId,
      productId,
      productTitle: purchase.productName || 'Digital Product',
      orderId: purchase.orderId,
      purchaseId: purchase.purchaseId,
      expiresAt,
      used: false,
    };

    await FirebaseRtdb.set(`downloadTokens/${tokenId}`, tokenData);

    res.json({
      success: true,
      token: tokenId,
      expiresAt,
      downloadUrl: `/api/downloads/stream?token=${tokenId}`,
    });
  } catch {
    res.status(500).json({ success: false, message: 'Failed to generate download token.' });
  }
});

function downloadAudit(req: Request, token: { userId: string; orderId: string; productId: string }, source: string) {
  const requestId = generateRequestId();
  return (eventType: 'EMAIL_DOWNLOAD_LINK_REQUESTED' | 'DOWNLOAD_COMPLETED' | 'DOWNLOAD_FAILED') =>
    AuditLogger.log({
      eventType,
      eventStatus: eventType === 'DOWNLOAD_FAILED' ? 'FAILED' : 'SUCCESS',
      requestId,
      userId: token.userId,
      orderId: token.orderId,
      productId: token.productId,
      source,
      ip: getPaymentRequestIp(req),
    }).catch(() => console.warn('Could not save download audit event:', requestId, eventType));
}

function recordDownloadTransfer(res: Response, audit: ReturnType<typeof downloadAudit>) {
  // close fires after finish for a successful transfer and also on a disconnect.
  waitUntil(new Promise<void>((resolve) => {
    res.once('close', () => {
      void audit(res.writableFinished ? 'DOWNLOAD_COMPLETED' : 'DOWNLOAD_FAILED').then(() => resolve());
    });
  }));
}

app.get('/api/downloads/stream', async (req: Request, res: Response) => {
  try {
    const token = req.query.token as string;
    if (typeof token !== 'string' || !/^DL-TOK-[A-Za-z0-9_-]{32}$/.test(token)) {
      return res.status(400).send('A valid download token is required.');
    }

    const tokenData = await FirebaseRtdb.get<any>(`downloadTokens/${token}`);
    if (!tokenData) {
      return res.status(403).send('Invalid download token.');
    }

    if (Date.now() > tokenData.expiresAt) {
      await FirebaseRtdb.delete(`downloadTokens/${token}`);
      return res.status(403).send('Download link has expired.');
    }

    if (tokenData.used) {
      return res.status(403).send('Download link has already been used.');
    }

    // Re-check the active purchase immediately before opening the protected file.
    const purchase = await findPaidPurchase(tokenData.userId, tokenData.productId, tokenData.purchaseId, tokenData.orderId);

    if (!purchase) {
      return res.status(403).send('Active purchase access not found for this download.');
    }

    const currentCount = purchase.downloadCount || 0;
    const limit = purchase.downloadLimit || 10;
    if (currentCount >= limit) {
      return res.status(403).send('Download limit has been reached for this purchase.');
    }

    // Open the remote object before consuming the one-time token. This avoids
    // burning a customer's token when storage is temporarily unavailable.
    const source = await SecureFileManager.openProductFile(tokenData.productId);

    tokenData.used = true;
    await FirebaseRtdb.set(`downloadTokens/${token}`, tokenData);

    purchase.downloadCount = currentCount + 1;
    await FirebaseRtdb.savePurchase(tokenData.userId, purchase.purchaseId, purchase);

    const filename = `${tokenData.productId}-package.zip`;
    recordDownloadTransfer(res, downloadAudit(req, tokenData, 'ACCOUNT_DOWNLOAD'));
    SecureFileManager.streamProductFileToResponse(source, filename, res);
  } catch (err: any) {
    if (!res.headersSent) {
      const isConfigurationError = String(err?.message || '').includes('PRODUCT_DOWNLOAD_URL');
      return res
        .status(isConfigurationError ? 503 : 502)
        .send(isConfigurationError ? 'Product download is not configured yet.' : 'Product download is temporarily unavailable.');
    }
    res.destroy(err);
  }
});

const handleEmailDownload = async (req: Request, res: Response) => {
  try {
    const rawToken = req.method === 'POST' ? req.body?.token : req.query.token;
    const confirmationPage = req.path.endsWith('/confirm');
    if (typeof rawToken !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(rawToken)) {
      return res.status(400).send('A valid email download token is required.');
    }

    const tokenHash = hashEmailDownloadToken(rawToken);
    const tokenPath = `emailDownloadTokens/${tokenHash}`;
    const tokenData = await FirebaseRtdb.get<any>(tokenPath);
    if (!tokenData) {
      return res.status(403).send('Invalid download link.');
    }

    if (Date.now() > tokenData.expiresAt) {
      await FirebaseRtdb.delete(tokenPath);
      return res.status(403).send('Download link has expired. Open your Purchase Dashboard on our website to create a new link.');
    }

    if (tokenData.used) {
      return res.status(403).send('Download link has already been used. Open your Purchase Dashboard on our website to create a new link.');
    }

    const purchase = await findPaidPurchase(tokenData.userId, tokenData.productId, tokenData.purchaseId, tokenData.orderId);

    if (!purchase) {
      return res.status(403).send('Active purchase access not found for this download.');
    }

    const audit = downloadAudit(req, tokenData, 'EMAIL_DOWNLOAD');
    if (req.method === 'GET') waitUntil(audit('EMAIL_DOWNLOAD_LINK_REQUESTED'));
    if (confirmationPage) {
      res.set('Cache-Control', 'private, no-store');
      res.set('Referrer-Policy', 'no-referrer');
      return res.type('html').send(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Download your FFDigital purchase</title></head>
<body><main><h1>Download your FFDigital purchase</h1>
<p>Select Download ZIP to save the purchased files to your device.</p>
<form method="post" action="/api/downloads/email">
<input type="hidden" name="token" value="${rawToken}">
<button type="submit">Download ZIP</button>
</form></main></body></html>`);
    }

    const currentCount = Number(purchase.downloadCount || 0);
    const limit = Number(purchase.downloadLimit || 10);
    if (currentCount >= limit) {
      return res.status(403).send('Download limit has been reached for this purchase.');
    }

    const source = await SecureFileManager.openProductFile(tokenData.productId);

    tokenData.used = true;
    tokenData.usedAt = new Date().toISOString();
    await FirebaseRtdb.set(tokenPath, tokenData);

    purchase.downloadCount = currentCount + 1;
    await FirebaseRtdb.savePurchase(tokenData.userId, purchase.purchaseId, purchase);

    recordDownloadTransfer(res, audit);
    SecureFileManager.streamProductFileToResponse(source, `${tokenData.productId}-package.zip`, res);
  } catch (err: any) {
    if (!res.headersSent) {
      const isConfigurationError = String(err?.message || '').includes('PRODUCT_DOWNLOAD_URL');
      return res
        .status(isConfigurationError ? 503 : 502)
        .send(isConfigurationError ? 'Product download is not configured yet.' : 'Product download is temporarily unavailable.');
    }
    res.destroy(err);
  }
};

app.get('/api/downloads/email/confirm', handleEmailDownload);
app.get('/api/downloads/email', handleEmailDownload); // Previously issued email links
app.post('/api/downloads/email', handleEmailDownload);

app.get('/api/invoices/email', async (req: Request, res: Response) => {
  try {
    const rawToken = typeof req.query.token === 'string' ? req.query.token : '';
    if (!/^[A-Za-z0-9_-]{43}$/.test(rawToken)) {
      return res.status(400).send('A valid invoice token is required.');
    }

    const tokenHash = hashEmailDownloadToken(rawToken);
    const tokenPath = `invoiceDownloadTokens/${tokenHash}`;
    const tokenData = await FirebaseRtdb.get<any>(tokenPath);
    if (!tokenData) {
      return res.status(403).send('Invalid invoice link.');
    }

    if (Date.now() > tokenData.expiresAt) {
      await FirebaseRtdb.delete(tokenPath);
      return res.status(403).send('Invoice link has expired. Open your Purchase Dashboard on our website to view the order.');
    }

    const currentCount = Number(tokenData.downloadCount || 0);
    const limit = Number(tokenData.downloadLimit || 10);
    if (currentCount >= limit) {
      return res.status(403).send('Invoice download limit has been reached.');
    }

    const order = await FirebaseRtdb.getGlobalOrder(tokenData.orderId);
    if (
      !order || !Array.isArray(order.items) ||
      !order.items.some((item: any) => isPaidOrderForProduct(order, tokenData.userId, item.productId))
    ) {
      return res.status(403).send('Paid order not found for this invoice.');
    }

    const invoice = await buildInvoicePdf(order);
    tokenData.downloadCount = currentCount + 1;
    tokenData.lastDownloadedAt = new Date().toISOString();
    await FirebaseRtdb.set(tokenPath, tokenData);

    const orderNumber = String(order.orderNumber || order.id || 'order')
      .replace(/[^a-zA-Z0-9_-]/g, '-')
      .slice(0, 80);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="invoice-${orderNumber}.pdf"`);
    res.setHeader('Content-Length', invoice.length);
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    return res.status(200).send(invoice);
  } catch {
    return res.status(500).send('Invoice is temporarily unavailable.');
  }
});

// Admin Audit Logs & Analytics
app.get('/api/admin/audit-logs', requireAdmin, async (req: AuthenticatedRequest, res) => {
  try {
    const logs = await AuditLogger.getAllLogs(100);
    res.json({ success: true, logs });
  } catch {
    res.status(500).json({ success: false, message: 'Failed to fetch audit logs.' });
  }
});

export default app;
