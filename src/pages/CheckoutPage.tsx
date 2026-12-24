import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  CreditCard,
  Lock,
  CheckCircle2,
  XCircle,
  Download,
  ChevronRight,
  PackageCheck,
  RefreshCw,
  Clock,
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { useApp } from '../context/AppContext';
import { useToast } from '../context/ToastContext';
import { OrderService } from '../services/OrderService';
import { PaymentService } from '../services/PaymentService';
import { isVerifiedPaidOrder, verifyReturnedPayment } from '../services/PaymentVerification';
import { Order } from '../types';
import { EmptyState } from '../components/EmptyState';

export const CheckoutPage: React.FC = () => {
  const {
    cartItems,
    cartSummary,
    appliedCoupon,
    clearCart,
    currentUser,
    ensureGuestSession,
    markCustomerPurchased,
    navigate,
    searchParams,
  } = useApp();
  const { showToast } = useToast();

  // Form State
  const [customerName, setCustomerName] = useState(currentUser?.name || '');
  const [customerEmail, setCustomerEmail] = useState(currentUser?.email || '');
  const [customerPhone, setCustomerPhone] = useState(currentUser?.mobile || '');
  const [paymentMethod] = useState<'sabpaisa'>('sabpaisa');
  const [agreeTerms, setAgreeTerms] = useState(false);

  // Processing & Completed State
  const [isProcessing, setIsProcessing] = useState(false);
  const [completedOrder, setCompletedOrder] = useState<Order | null>(null);
  const [verificationError, setVerificationError] = useState<string | null>(null);
  const [paymentView, setPaymentView] = useState<'checking' | 'pending' | 'failed' | 'expired'>('checking');

  // Handle Redirect Back from SabPaisa
  useEffect(() => {
    let isCancelled = false;
    const status = searchParams.status;
    const orderId = searchParams.orderId;

    if (['success', 'pending', 'failed', 'expired'].includes(status || '') && orderId) {
      let retryTimer: number | undefined;
      let lastVerificationMessage: string | undefined;
      const verificationStartedAt = Date.now();
      const canRetry = (attempt: number) => attempt < 14 && Date.now() - verificationStartedAt < 60_000;
      setVerificationError(null);
      setPaymentView('checking');

      const poll = async (attempt: number) => {
        try {
          const outcome = await verifyReturnedPayment(
            () => OrderService.fetchOrderById(orderId),
            async () => {
              const response = await fetch(`/api/payments/sabpaisa/reconcile/${encodeURIComponent(orderId)}`, {
                method: 'POST',
                credentials: 'include',
                cache: 'no-store',
              });
              const result = await response.json().catch(() => null);
              return { ...result, httpStatus: response.status };
            },
          );
          if (isCancelled) return;
          if (outcome.kind === 'auth_required') {
            setPaymentView('pending');
            setVerificationError('We could not verify this browser session automatically. Please check your email inbox for your invoice and download links, or refresh your dashboard.');
            return;
          }
          if (outcome.kind === 'paid') {
            OrderService.saveOrderLocally(outcome.order);
            markCustomerPurchased({
              id: outcome.order.userId,
              name: outcome.order.customer?.fullName || outcome.order.customerName,
              email: outcome.order.customer?.email || outcome.order.customerEmail,
              mobile: outcome.order.customer?.phone,
            });
            setCompletedOrder(outcome.order);
            clearCart();
            try {
              confetti({ particleCount: 120, spread: 80, origin: { y: 0.6 } });
            } catch {}
            showToast('success', 'Payment Successful', 'Your payment is confirmed and products have been delivered.');
            return;
          }
          if (outcome.kind === 'failed' || outcome.kind === 'expired') {
            setPaymentView(outcome.kind);
            setVerificationError(outcome.message);
            // A concurrent webhook can still confirm a payment after this callback.
            if (attempt < 3 && canRetry(attempt)) {
              retryTimer = window.setTimeout(() => { void poll(attempt + 1); }, 2000);
            }
            return;
          }
          setPaymentView('pending');
          if (canRetry(attempt)) {
            lastVerificationMessage = outcome.message || lastVerificationMessage;
            retryTimer = window.setTimeout(() => { void poll(attempt + 1); }, 2000);
          } else {
            setVerificationError(outcome.message || lastVerificationMessage ||
              'Payment is still pending. Check again or view the order in your account.');
          }
        } catch {
          if (isCancelled) return;
          setPaymentView('pending');
          if (canRetry(attempt)) {
            retryTimer = window.setTimeout(() => { void poll(attempt + 1); }, 2000);
          } else {
            setVerificationError('We could not get the latest result yet. Your order will update automatically when SabPaisa confirms it.');
          }
        }
      };

      void poll(0);
      return () => {
        isCancelled = true;
        if (retryTimer !== undefined) window.clearTimeout(retryTimer);
      };
    }
  }, [searchParams.status, searchParams.orderId]);

  useEffect(() => {
    if (!completedOrder || completedOrder.deliveryStatus === 'REVOKED' ||
        (isVerifiedPaidOrder(completedOrder) && completedOrder.emailDelivery?.status)) return;
    let attempts = 0;
    const timer = window.setInterval(() => {
      if (++attempts > 20) {
        window.clearInterval(timer);
        return;
      }
      void OrderService.fetchOrderById(completedOrder.id).then((latest) => {
        if (latest?.paymentStatus === 'PAID') {
          OrderService.saveOrderLocally(latest);
          setCompletedOrder(latest);
        }
      }).catch(() => undefined);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [completedOrder?.id, completedOrder?.deliveryStatus, completedOrder?.emailDelivery?.status]);

  // Sync customer form data when currentUser is loaded
  useEffect(() => {
    if (currentUser) {
      if (!customerName) setCustomerName(currentUser.name || '');
      setCustomerEmail(currentUser.email || '');
      if (!customerPhone) setCustomerPhone(currentUser.mobile || '');
    }
  }, [currentUser]);

  const handleProcessCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!agreeTerms) {
      showToast('error', 'Terms Required', 'Please accept the licensing terms and privacy policy.');
      return;
    }
    if (cartItems.length === 0) {
      showToast('error', 'Cart Empty', 'Add products to your cart before proceeding.');
      return;
    }

    const cleanName = customerName.trim();
    const cleanEmail = customerEmail.trim().toLowerCase();
    const sanitizedPhone = (customerPhone || '').replace(/\D/g, '').slice(-10);

    if (cleanName.length < 2) {
      showToast('error', 'Name Required', 'Please enter your full name (at least 2 characters).');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      showToast('error', 'Valid Email Required', 'Please enter a valid email address for product delivery.');
      return;
    }
    if (!/^[6-9][0-9]{9}$/.test(sanitizedPhone)) {
      showToast('error', 'Valid Mobile Required', 'Please enter a valid 10-digit Indian mobile number.');
      return;
    }

    setIsProcessing(true);

    try {
      // 0. Create/refresh passwordless browser-backed customer session
      const guestSession = await ensureGuestSession({
        name: cleanName,
        email: cleanEmail,
        mobile: sanitizedPhone,
      });
      if (!guestSession.success) {
        throw new Error(guestSession.message || 'Could not verify your checkout details.');
      }

      // 1. Create a pending order via backend API
      const pendingOrder = await OrderService.createPendingOrderAsync(
        cartItems,
        {
          fullName: cleanName,
          email: cleanEmail,
          country: 'India',
          phone: sanitizedPhone,
        } as any,
        cartSummary.discount,
        appliedCoupon?.code,
        'SabPaisa UPI/Cards/Netbanking'
      );

      // 2. Initiate SabPaisa PG 3.0 Payment Session via backend
      const initResult = await PaymentService.initiateSabpaisaPayment(pendingOrder.id, agreeTerms);

      let validCheckoutUrl = '';
      if (initResult.checkoutUrl) {
        try {
          const parsedUrl = new URL(initResult.checkoutUrl);
          if (parsedUrl.protocol === 'https:') {
            validCheckoutUrl = parsedUrl.toString();
          }
        } catch {
          validCheckoutUrl = '';
        }
      }

      if (initResult.success && validCheckoutUrl) {
        // 3. Redirect user to SabPaisa hosted checkout URL
        window.location.assign(validCheckoutUrl);
      } else {
        setIsProcessing(false);
        showToast('error', 'Initiation Failed', initResult.message || 'Could not initiate SabPaisa gateway.');
      }
    } catch (err: any) {
      setIsProcessing(false);
      showToast('error', 'Checkout Error', err.message || 'An error occurred during checkout initiation.');
    }
  };

  const handleSecureDownload = async (productId: string, defaultName: string) => {
    try {
      showToast('info', 'Authorizing Download', 'Validating purchase access and secure token...');
      const res = await OrderService.requestDownloadToken(productId);
      if (res.success && res.downloadUrl) {
        showToast('success', 'Download Initiated', `Streaming ${defaultName}...`);
        const a = document.createElement('a');
        a.href = res.downloadUrl;
        a.download = defaultName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      } else {
        showToast('error', 'Download Denied', res.message || 'Unable to authorize download.');
      }
    } catch (err) {
      showToast('error', 'Download Failed', 'Could not request secure download link.');
    }
  };

  // SUCCESS CONFIRMATION VIEW
  if (completedOrder) {
    const deliveryReady = isVerifiedPaidOrder(completedOrder);
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6 sm:space-y-8">
      {/* Success Header */}
      <div className="bg-white rounded-xl border border-emerald-200 shadow-sm p-6 sm:p-10 text-center space-y-5">
        <div className="w-16 h-16 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto">
          <CheckCircle2 className="w-9 h-9" />
        </div>

        <div className="space-y-2">
          <span className="text-xs font-semibold uppercase tracking-widest text-emerald-600">
            Payment Successful
          </span>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight leading-tight">
            {deliveryReady ? 'Thank You For Your Purchase!' : 'Payment Confirmed'}
          </h1>
          <p className="text-slate-600 text-xs sm:text-base max-w-lg mx-auto leading-relaxed">
            {deliveryReady ? 'Your digital products are ready for' : 'We are preparing digital access for'}{' '}
            <strong className="text-slate-900 break-all">{completedOrder.customerEmail || completedOrder.customer?.email}</strong>.
          </p>
          <p className="text-slate-600 text-xs sm:text-sm">
            Invoice: <strong>{completedOrder.invoiceNumber || `INV-${completedOrder.orderNumber}`}</strong>
            {completedOrder.emailDelivery?.status === 'sent'
              ? ' · Confirmation email accepted for delivery.'
              : completedOrder.emailDelivery?.status === 'failed' || completedOrder.emailDelivery?.status === 'not_configured'
                ? ' · Email delivery needs attention. Your order remains available in your account.'
                : ' · Confirmation email is being prepared. Your order is saved in your account.'}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-6 px-4 py-3 sm:py-3.5 bg-slate-50 rounded-lg border border-slate-200 text-xs font-mono font-semibold text-slate-700">
          <span className="break-all">Reference: <strong className="text-slate-900">{completedOrder.orderNumber}</strong></span>
          <span className="hidden sm:inline text-slate-300">•</span>
          <span className="truncate tabular-nums">Paid: <strong className="text-emerald-700">₹{completedOrder.total.toFixed(2)}</strong></span>
        </div>
      </div>

      {!deliveryReady && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-5 sm:p-6 text-sm text-blue-900 leading-relaxed">
          Payment is confirmed. Your files and email are being prepared. Check My Account in a moment for your downloads and invoice.
        </div>
      )}

      {/* Digital Downloads Card */}
      {deliveryReady && (
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-5 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100">
          <div className="flex items-center gap-3 min-w-0">
            <PackageCheck className="w-5 h-5 text-blue-600 shrink-0" />
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 truncate">Your Vault Access</h2>
          </div>
          <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded border border-emerald-200 uppercase tracking-wider self-start sm:self-center">
            Instant Access
          </span>
        </div>

        <div className="p-5 sm:p-7 space-y-5">
          <div className="space-y-4">
            {completedOrder.items.map((item, idx) => (
              <div
                key={idx}
                className="p-4 sm:p-5 rounded-xl bg-slate-50 border border-slate-200 space-y-4 transition-colors hover:border-slate-300"
              >
                <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-4 sm:flex sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-blue-600">
                      {item.product?.categoryLabel || item.category || 'Digital Product'}
                    </span>
                    <h3 className="text-base sm:text-lg font-bold text-slate-900 mt-1 break-words">{item.product?.title || item.productTitle}</h3>
                    <p className="text-xs text-slate-500 mt-1 truncate">
                      Archive: {item.product?.slug || item.productSlug || item.productId}-v{item.product?.version || item.version || '1.0'}.zip ({item.product?.fileSize || item.fileSize || 'Size varies'})
                    </p>
                  </div>

                  <button
                    id={`download-archive-btn-${idx}`}
                    onClick={() => handleSecureDownload(item.productId || item.product?.id, `${item.product?.slug || item.productSlug || item.productId}-v${item.product?.version || item.version || '1.0'}.zip`)}
                    className="p-2 sm:px-5 sm:py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg text-xs transition-colors flex items-center justify-center gap-2 min-h-[44px] min-w-[44px] sm:min-w-0 shrink-0 cursor-pointer"
                  >
                    <Download className="w-4 h-4 shrink-0" />
                    <span className="hidden sm:inline">Download Package</span>
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="pt-5 flex flex-col sm:flex-row items-center justify-between gap-4 border-t border-slate-100">
            <button
              onClick={() => navigate('/account')}
              className="w-full sm:w-auto text-xs sm:text-sm font-semibold text-blue-600 hover:text-blue-700 flex items-center justify-center gap-1.5 py-2 group min-h-[44px] cursor-pointer"
            >
              <span className="truncate">View All Orders in Dashboard</span>
              <ChevronRight className="w-4 h-4 shrink-0" />
            </button>

            <button
              onClick={() => navigate('/products')}
              className="w-full sm:w-auto px-6 py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-lg text-xs sm:text-sm transition-colors min-h-[44px] cursor-pointer"
            >
              Continue Browsing Store
            </button>
          </div>
        </div>
      </div>
      )}
    </div>
    );
  }

  // The URL is a hint; order and gateway state decide the visible result.
  const isReturningFromGateway = (['success', 'pending', 'failed', 'expired'].includes(searchParams.status || '') &&
    Boolean(searchParams.orderId)) || searchParams.status === 'unknown';
  if (isReturningFromGateway) {
    const unknown = searchParams.status === 'unknown';
    const expired = paymentView === 'expired';
    const failed = paymentView === 'failed' || expired;
    const checking = paymentView === 'checking' && !unknown;
    return (
      <div className="max-w-4xl mx-auto px-4 py-12 sm:py-16 text-center space-y-6 min-w-0">
        <div className={`w-20 h-20 rounded-full flex items-center justify-center mx-auto ${failed ? 'bg-red-50 text-red-600' : checking ? 'bg-blue-50 text-blue-600' : 'bg-amber-50 text-amber-600'}`}>
          {failed ? <XCircle className="w-10 h-10" /> : <Clock className="w-10 h-10" />}
        </div>
        <div className="space-y-2">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 break-words">
            {unknown ? 'Payment Status Unavailable' : expired ? 'Payment Expired' : failed ? 'Payment Failed' : checking ? 'Checking Payment Status' : 'Payment Pending'}
          </h1>
          <p className="text-slate-600 max-w-lg mx-auto text-sm leading-relaxed">
            {unknown ? 'We could not match this payment return. Check your orders before attempting another payment.' : expired ? 'The payment session expired. Check your order and bank status before starting a new checkout.' : failed
              ? 'The gateway reported an unsuccessful payment. No download access was granted. If you were charged, your saved order will update when SabPaisa confirms the final result.'
              : checking
                ? 'Loading the latest result for your order.'
                : 'The bank has not confirmed this payment yet. This page updates automatically when a confirmed result arrives.'}
          </p>
        </div>
        {verificationError && <p className={`max-w-md mx-auto p-4 rounded-xl text-sm break-words ${failed ? 'bg-red-50 text-red-800 border border-red-200' : 'bg-amber-50 text-amber-800 border border-amber-200'}`}>{verificationError}</p>}
        <div className="flex flex-wrap justify-center gap-3 max-w-md mx-auto">
          {failed && <button onClick={() => navigate('/checkout')} className="px-5 py-3 bg-blue-600 text-white font-semibold rounded-lg min-h-[44px]">Return to Checkout</button>}
          <button onClick={() => navigate('/account')}
            className="px-5 py-3 bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 font-semibold rounded-lg min-h-[44px] cursor-pointer">
            View My Orders
          </button>
        </div>
        {searchParams.orderId && <p className="text-xs text-slate-500 break-all">Order: {searchParams.orderId}</p>}
      </div>
    );
  }

  // EMPTY CART GUARD (Direct Checkout Visits)
  if (cartItems.length === 0) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <EmptyState
          type="cart"
          title="Your checkout bag is empty"
          description="Select any digital product and click Buy Now to enter your name, email, and mobile number for instant purchase."
          actionText="Browse Digital Catalog"
          actionPath="/products"
        />
      </div>
    );
  }

  // STANDARD CHECKOUT FORM VIEW
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Checkout Form (7 cols) */}
        <div className="lg:col-span-7 space-y-6">
          <form onSubmit={handleProcessCheckout} className="space-y-6">
            {/* 1. Customer Digital Delivery Info */}
            <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
              <h3 className="text-base font-bold text-slate-900 pb-3 border-b border-slate-100 flex items-center gap-2.5">
                <span className="w-6 h-6 rounded-full bg-slate-100 border border-slate-200 text-slate-800 text-xs font-bold flex items-center justify-center tabular-nums">
                  1
                </span>
                <span>Customer &amp; Digital Delivery Info</span>
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Full Name</label>
                  <input
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="e.g. Alex Henderson"
                    className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Email Address <span className="text-slate-400 font-normal">(for product delivery)</span>
                  </label>
                  <input
                    id="checkout-email"
                    type="email"
                    required
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Indian Mobile Number</label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-slate-400 font-semibold">+91</span>
                    <input
                      type="tel"
                      required
                      pattern="[6-9][0-9]{9}"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                      placeholder="9998887776"
                      className="w-full pl-12 pr-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white tabular-nums"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Billing Country</label>
                  <div className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg font-medium text-slate-700">India</div>
                </div>
              </div>
            </div>

            {/* 2. Payment Method Selector */}
            <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
              <h3 className="text-base font-bold text-slate-900 pb-3 border-b border-slate-100 flex items-center gap-2.5">
                <span className="w-6 h-6 rounded-full bg-slate-100 border border-slate-200 text-slate-800 text-xs font-bold flex items-center justify-center tabular-nums">
                  2
                </span>
                <span>Payment Method</span>
              </h3>

              <div className="space-y-3">
                <div
                  className="p-4 rounded-xl border border-blue-600 bg-blue-50/40 text-slate-900 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
                      <CreditCard className="w-5 h-5" />
                    </div>
                    <div>
                      <span className="text-sm font-semibold text-slate-900 block">UPI / Cards / Netbanking (SabPaisa)</span>
                      <span className="text-xs text-slate-500">Instant Authorization &amp; Direct Digital Access</span>
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-blue-700 bg-blue-100 px-2.5 py-1 rounded shrink-0">Selected</span>
                </div>
              </div>

              {/* Terms Checkbox */}
              <div className="pt-2 flex items-start gap-2.5">
                <input
                  type="checkbox"
                  id="agree-terms"
                  checked={agreeTerms}
                  onChange={(e) => setAgreeTerms(e.target.checked)}
                  className="mt-1 rounded text-blue-600 accent-blue-600 w-4 h-4 cursor-pointer shrink-0"
                />
                <label htmlFor="agree-terms" className="text-xs text-slate-600 leading-relaxed cursor-pointer select-none">
                  I explicitly acknowledge and agree to the FFDigital{' '}
                  <button
                    type="button"
                    onClick={() => navigate('/terms')}
                    className="text-blue-600 font-semibold hover:underline inline-block align-baseline"
                  >
                    Terms &amp; Conditions
                  </button>
                  ,{' '}
                  <button
                    type="button"
                    onClick={() => navigate('/refund')}
                    className="text-blue-600 font-semibold hover:underline inline-block align-baseline"
                  >
                    Refund Policy
                  </button>
                  , and{' '}
                  <button
                    type="button"
                    onClick={() => navigate('/policies/delivery')}
                    className="text-blue-600 font-semibold hover:underline inline-block align-baseline"
                  >
                    Digital Delivery Policy
                  </button>
                  .
                </label>
              </div>
            </div>

            {/* Complete Purchase Button */}
            <button
              id="submit-order-btn"
              type="submit"
              disabled={isProcessing}
              className="w-full min-h-[48px] py-3.5 px-4 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold rounded-lg text-sm sm:text-base transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              {isProcessing ? (
                <>
                  <RefreshCw className="w-5 h-5 animate-spin" />
                  <span>Preparing Secure Checkout...</span>
                </>
              ) : (
                <>
                  <Lock className="w-4 h-4" />
                  <span className="tabular-nums">Complete Order &amp; Get Instant Access (₹{cartSummary.total.toFixed(2)})</span>
                </>
              )}
            </button>
          </form>
        </div>

        {/* Order Review Sidebar (5 cols) */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4 sticky top-24">
            <h3 className="text-base font-bold text-slate-900 pb-3 border-b border-slate-100 tabular-nums">
              Order Review ({cartItems.length} Items)
            </h3>

            <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto space-y-2">
              {cartItems.map((item) => (
                <div key={item.product.id} className="pt-2 flex justify-between gap-4 text-xs min-w-0">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-slate-900 line-clamp-2 break-words leading-tight">{item.product.title}</p>
                    <p className="text-slate-500 mt-0.5 tabular-nums">
                      Qty: {item.quantity}
                    </p>
                  </div>
                  <span className="font-mono font-semibold text-slate-900 shrink-0 tabular-nums">
                    ₹{(item.price * item.quantity).toFixed(2)}
                  </span>
                </div>
              ))}
            </div>

            <div className="pt-3 border-t border-slate-100 space-y-2 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal:</span>
                <span className="font-mono tabular-nums">₹{cartSummary.subtotal.toFixed(2)}</span>
              </div>
              {cartSummary.discount > 0 && (
                <div className="flex justify-between text-emerald-700 font-semibold">
                  <span>Discount ({appliedCoupon?.code}):</span>
                  <span className="font-mono tabular-nums">-₹{cartSummary.discount.toFixed(2)}</span>
                </div>
              )}
              <div className="flex justify-between text-slate-600">
                <span>Delivery:</span>
                <span className="text-emerald-700 font-semibold">Instant Digital Delivery</span>
              </div>
              <div className="pt-2 border-t border-slate-100 flex justify-between items-baseline">
                <span className="text-sm font-bold text-slate-900">Total Price:</span>
                <span className="text-xl font-bold text-slate-900 font-mono tabular-nums">
                  ₹{cartSummary.total.toFixed(2)}
                </span>
              </div>
            </div>

            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <span className="font-semibold text-slate-900 block">FFDigital Verified Delivery Guarantee</span>
                <p className="text-slate-600 leading-relaxed">
                  Your download link is emailed as soon as payment is verified. If you have not successfully downloaded the ZIP, see the Refund &amp; Cancellation Policy for how to request a refund.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
