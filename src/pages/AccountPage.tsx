import React, { useState, useEffect } from 'react';
import {
  User as UserIcon,
  Package,
  Download,
  LogOut,
  ShieldCheck,
  FolderDown,
  Heart,
  Settings,
  CheckCircle2,
  Lock,
  Mail,
  Phone,
  ArrowRight,
  Eye,
  KeyRound,
  Calendar,
  Building,
  Globe,
  AlertCircle,
  Clock,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useToast } from '../context/ToastContext';
import { OrderService } from '../services/OrderService';
import { DownloadService } from '../services/DownloadService';
import type { Order } from '../types';
import { EmptyState } from '../components/EmptyState';
import { Modal } from '../components/Modal';

const formatISTDate = (isoString?: string): string => {
  if (!isoString) return 'Not recorded';
  try {
    const date = new Date(isoString);
    if (isNaN(date.getTime())) return isoString;
    
    return date.toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  } catch (err) {
    return isoString;
  }
};

export const AccountPage: React.FC = () => {
  const {
    currentUser,
    isAuthenticated,
    signOut,
    updateProfile,
    wishlistCount,
    currentPath,
    navigate,
  } = useApp();
  const { showToast } = useToast();

  // Tab State synced with current path
  const getInitialTab = (): 'orders' | 'downloads' | 'settings' => {
    if (currentPath === '/account/downloads') return 'downloads';
    if (currentPath === '/account/settings') return 'settings';
    return 'orders';
  };

  const [activeTab, setActiveTab] = useState<'orders' | 'downloads' | 'settings'>(getInitialTab);

  useEffect(() => {
    if (currentPath === '/account/downloads') setActiveTab('downloads');
    else if (currentPath === '/account/settings') setActiveTab('settings');
    else if (currentPath === '/account/orders' || currentPath === '/account') setActiveTab('orders');
  }, [currentPath]);

  const switchTab = (tab: 'orders' | 'downloads' | 'settings') => {
    setActiveTab(tab);
    if (tab === 'orders') navigate('/account/orders');
    else if (tab === 'downloads') navigate('/account/downloads');
    else if (tab === 'settings') navigate('/account/settings');
  };

  // Profile Edit Inputs
  const [profileName, setProfileName] = useState(currentUser?.name || '');
  const [profileCompany, setProfileCompany] = useState(currentUser?.company || '');
  const [profileCountry, setProfileCountry] = useState(currentUser?.country || 'United States');
  const [isUpdating, setIsUpdating] = useState(false);

  useEffect(() => {
    if (currentUser) {
      setProfileName(currentUser.name || '');
      setProfileCompany(currentUser.company || '');
      setProfileCountry(currentUser.country || 'United States');
    }
  }, [currentUser]);

  // Invoice Modal State
  const [viewingOrder, setViewingOrder] = useState<any | null>(null);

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

  const [orders, setOrders] = useState<Order[]>(() => OrderService.getOrders());
  useEffect(() => {
    let active = true;
    setOrders(OrderService.getOrders());
    if (currentUser) {
      void OrderService.fetchUserOrders().then((latestOrders) => {
        if (active) setOrders(latestOrders);
      });
    }
    return () => { active = false; };
  }, [currentUser?.id]);

  const downloads = orders
    .filter((order) => order.paymentStatus?.toUpperCase() === 'PAID' &&
      order.deliveryStatus === 'DELIVERED' && order.downloadStatus === 'AVAILABLE' &&
      !['REFUNDED', 'PARTIALLY_REFUNDED', 'REVOKED', 'CANCELLED', 'FAILED'].includes(String(order.status).toUpperCase()) &&
      order.paymentProvider === 'SabPaisa' && Boolean(order.transactionId))
    .flatMap((order) => order.items.map((item) => ({ ...item, orderId: order.id })));

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsUpdating(true);
    try {
      const res = await updateProfile({
        name: profileName,
        company: profileCompany,
        country: profileCountry,
      });
      if (res.success) {
        showToast('success', 'Profile Updated', 'Your customer details have been synchronized.');
      } else {
        showToast('error', 'Update Failed', 'Could not save profile changes.');
      }
    } finally {
      setIsUpdating(false);
    }
  };

  const handleProtectedDownload = async (orderId: string, productId: string, fileName: string) => {
    showToast('info', 'Verifying Token', `Authorizing digital package for ${fileName}...`);
    try {
      const authResult = await DownloadService.getProtectedDownload(orderId, productId);
      if (authResult.success && authResult.downloadUrl) {
        showToast('success', 'Download Authorized', `Starting secure transfer of ${fileName}`);
        const a = document.createElement('a');
        a.href = authResult.downloadUrl;
        a.download = fileName.endsWith('.zip') ? fileName : `${fileName}.zip`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      } else {
        showToast('error', 'Download Unauthorized', authResult.message || 'Access denied.');
      }
    } catch {
      showToast('error', 'Download Error', 'Could not generate verified download token.');
    }
  };

  const handleInvoiceDownload = async (order: Order) => {
    try {
      const response = await fetch(`/api/orders/${encodeURIComponent(order.id)}/invoice`, {
        credentials: 'include', cache: 'no-store',
      });
      if (!response.ok) throw new Error('Invoice is unavailable.');
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = `invoice-${order.invoiceNumber || `INV-${order.orderNumber}`}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch {
      showToast('error', 'Invoice Unavailable', 'Could not download your invoice. Please retry.');
    }
  };

  const hasCustomerDashboard = Boolean(
    currentUser && (currentUser.hasPurchased || orders.length > 0 || currentUser.role === 'admin' || !currentUser.isGuest)
  );

  // NO PURCHASE YET: Explain automatic browser-storage dashboard creation
  if (!currentUser || !hasCustomerDashboard) {
    return (
      <div className="max-w-lg mx-auto px-4 py-16 space-y-6">
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-8 text-center space-y-6">
          <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-600 border border-blue-200 flex items-center justify-center mx-auto">
            <Package className="w-6 h-6" />
          </div>

          <div className="space-y-2">
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Customer Purchase Dashboard</h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              No login or password is required. Simply click Buy Now on any product, enter your name, email, and mobile number, and your personal dashboard will be created automatically in this browser right after payment.
            </p>
          </div>

          <div className="pt-2">
            <button
              onClick={() => navigate('/products')}
              className="w-full py-3 px-5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg text-sm transition-colors flex items-center justify-center gap-2 min-h-[44px] cursor-pointer"
            >
              <span>Browse Digital Catalog</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg flex items-center gap-3 text-xs text-slate-600 text-left">
            <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0" />
            <span>
              Purchased files and PDF invoices are also delivered directly to your email address immediately after checkout.
            </span>
          </div>
        </div>
      </div>
    );
  }

  // AUTHENTICATED: Dashboard View
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6 sm:space-y-8">
      {/* User Header Profile Card */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-6 overflow-hidden">
        <div className="flex items-start sm:items-center gap-4 sm:gap-5 min-w-0">
          <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl bg-slate-900 text-white font-bold text-xl sm:text-2xl flex items-center justify-center shrink-0">
            {currentUser.name.charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900 truncate">{currentUser.name}</h1>
              {currentUser.username && (
                <span className="text-xs font-mono font-medium text-slate-500 truncate">
                  @{currentUser.username}
                </span>
              )}
              <span className="text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-md inline-flex items-center gap-1 shrink-0">
                <CheckCircle2 className="w-3 h-3" />
                <span>Verified</span>
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-600 mt-1 flex items-center gap-2 min-w-0">
              <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="truncate">{currentUser.email}</span>
            </p>
            {currentUser.mobile && (
              <p className="text-xs sm:text-sm text-slate-600 mt-0.5 flex items-center gap-2 min-w-0 tabular-nums">
                <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="truncate">+91 {currentUser.mobile}</span>
              </p>
            )}
            <p className="text-xs text-slate-400 mt-1 flex items-center gap-1.5 min-w-0 tabular-nums">
              <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="truncate">Member since {formatISTDate(currentUser.createdAt)}</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start md:self-center flex-wrap shrink-0">
          <button
            onClick={() => navigate('/wishlist')}
            className="px-4 py-2.5 bg-white hover:bg-slate-50 text-slate-700 font-semibold rounded-lg text-xs transition-colors flex items-center gap-1.5 border border-slate-300 min-h-[44px] cursor-pointer tabular-nums"
          >
            <Heart className="w-3.5 h-3.5 text-rose-500 shrink-0" />
            <span className="truncate">Wishlist ({wishlistCount})</span>
          </button>

          <button
            onClick={() => navigate('/products')}
            className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg text-xs transition-colors flex items-center gap-1.5 min-h-[44px] cursor-pointer"
          >
            <Package className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Shop More</span>
          </button>
        </div>
      </div>

      {/* Main Tabs Navigation */}
      <div className="flex items-center gap-6 border-b border-slate-200 overflow-x-auto scrollbar-hide">
        <button
          id="account-tab-orders"
          onClick={() => switchTab('orders')}
          className={`flex items-center gap-2 pb-3 pt-1 text-xs sm:text-sm font-semibold border-b-2 transition-colors whitespace-nowrap min-h-[44px] cursor-pointer tabular-nums ${
            activeTab === 'orders'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-500 hover:text-slate-900 hover:border-slate-300'
          }`}
        >
          <Package className="w-4 h-4 shrink-0" />
          <span>Orders ({orders.length})</span>
        </button>

        <button
          id="account-tab-downloads"
          onClick={() => switchTab('downloads')}
          className={`flex items-center gap-2 pb-3 pt-1 text-xs sm:text-sm font-semibold border-b-2 transition-colors whitespace-nowrap min-h-[44px] cursor-pointer tabular-nums ${
            activeTab === 'downloads'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-500 hover:text-slate-900 hover:border-slate-300'
          }`}
        >
          <FolderDown className="w-4 h-4 shrink-0" />
          <span>Vault ({downloads.length})</span>
        </button>

        <button
          id="account-tab-settings"
          onClick={() => switchTab('settings')}
          className={`flex items-center gap-2 pb-3 pt-1 text-xs sm:text-sm font-semibold border-b-2 transition-colors whitespace-nowrap min-h-[44px] cursor-pointer ${
            activeTab === 'settings'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-500 hover:text-slate-900 hover:border-slate-300'
          }`}
        >
          <Settings className="w-4 h-4 shrink-0" />
          <span>Settings</span>
        </button>
      </div>

      {/* Tab 1: Orders */}
      {activeTab === 'orders' && (
        <div className="space-y-4">
          {orders.length === 0 ? (
            <EmptyState
              type="orders"
              title="No orders yet"
              description="Browse our digital store and purchase scripts, tools or resources to populate your order history."
              actionText="Shop Catalog"
              actionPath="/products"
            />
          ) : (
            orders.map((order) => (
              <div
                key={order.id}
                className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6 space-y-4 transition-colors hover:border-slate-300"
              >
                <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-4 sm:flex sm:flex-row sm:items-center sm:justify-between pb-4 border-b border-slate-100">
                  <div className="min-w-0">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">Reference</span>
                    <h3 className="text-sm sm:text-base font-bold text-slate-900 font-mono truncate tabular-nums">
                      {order.orderNumber}
                    </h3>
                    <span className="text-xs text-slate-500 block mt-0.5 tabular-nums">{formatISTDate(order.createdAt)}</span>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <span className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border tracking-wide ${
                      order.paymentStatus?.toUpperCase() === 'PAID'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-amber-50 text-amber-700 border-amber-200'
                    }`}>
                      {order.paymentStatus?.toUpperCase() === 'PAID' ? 'PAID' : order.status.toUpperCase()}
                    </span>
                    <button
                      onClick={() => setViewingOrder(order)}
                      className="p-2 sm:px-3.5 sm:py-2 bg-slate-50 hover:bg-slate-100 text-slate-700 font-semibold rounded-lg text-xs transition-colors flex items-center gap-1.5 border border-slate-200 min-h-[44px] min-w-[44px] sm:min-w-0 cursor-pointer"
                    >
                      <Eye className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                      <span className="hidden sm:inline">Details</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-3">
                  {order.items.map((item, iIdx) => (
                    <div key={iIdx} className="flex items-start justify-between gap-4 text-xs sm:text-sm">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate">{item.product.title}</p>
                        <p className="text-xs text-slate-500 mt-0.5 truncate tabular-nums">
                          Qty: {item.quantity || 1}
                        </p>
                      </div>
                      <span className="font-mono font-semibold text-slate-900 shrink-0 text-right tabular-nums">
                        ₹{(item.price * (item.quantity || 1)).toFixed(2)}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3">
                  <div className="flex items-center gap-2 text-xs text-slate-500 font-medium min-w-0">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span className="truncate">Method: {order.paymentMethod ? order.paymentMethod.toUpperCase() : 'GATEWAY'}</span>
                  </div>
                  <div className="flex items-baseline justify-end gap-2">
                    <span className="text-xs font-medium text-slate-500">Total</span>
                    <span className="text-lg font-bold text-slate-900 font-mono tabular-nums">
                      ₹{order.total.toFixed(2)}
                    </span>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Tab 2: Downloads */}
      {activeTab === 'downloads' && (
        <div className="space-y-4">
          {downloads.length === 0 ? (
            <EmptyState
              type="orders"
              title="No active downloads found"
              description="All digital products purchased under this account appear here with secure download authorization."
              actionText="Browse Catalog"
              actionPath="/products"
            />
          ) : (
            downloads.map((item, idx) => (
              <div
                key={idx}
                className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6 space-y-4 transition-colors hover:border-slate-300"
              >
                <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-4 sm:flex sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <span className="text-xs font-semibold uppercase tracking-wider text-blue-600 block">
                      {item.product.categoryLabel}
                    </span>
                    <h3 className="text-base sm:text-lg font-bold text-slate-900 mt-1 truncate">{item.product.title}</h3>
                    <p className="text-xs text-slate-500 mt-1 line-clamp-1 tabular-nums">
                      Version: <strong className="text-slate-800">v{item.product.version || '1.0.0'}</strong> • Archive: {item.product.fileSize || '25 MB'}
                    </p>
                  </div>

                  <button
                    onClick={() =>
                      handleProtectedDownload(
                        (item as any).orderId || 'ord_direct',
                        item.productId,
                        `${item.product.slug}-v${item.product.version || '1.0.0'}.zip`
                      )
                    }
                    className="p-2.5 sm:px-4 sm:py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg text-xs sm:text-sm transition-colors flex items-center justify-center gap-2 min-h-[44px] min-w-[44px] sm:min-w-0 shrink-0 cursor-pointer"
                  >
                    <Download className="w-4 h-4 shrink-0" />
                    <span className="hidden sm:inline">Download (.ZIP)</span>
                  </button>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center gap-2 text-xs text-slate-500">
                  <FolderDown className="w-4 h-4 text-blue-600 shrink-0" />
                  <span>Digital Asset Ready</span>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Tab 3: Account Settings */}
      {activeTab === 'settings' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-6 sm:p-8 space-y-6">
            <h3 className="text-lg font-bold text-slate-900 pb-3 border-b border-slate-100 flex items-center gap-2">
              <Settings className="w-5 h-5 text-blue-600" />
              <span>Customer Information</span>
            </h3>

            <form onSubmit={handleUpdateProfile} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Full Name
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={profileName}
                    onChange={(e) => setProfileName(e.target.value)}
                    required
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 min-h-[42px]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Username
                  </label>
                  <input
                    type="text"
                    disabled
                    value={`@${currentUser.username || 'user'}`}
                    className="w-full px-3.5 py-2.5 text-sm bg-slate-100 border border-slate-200 rounded-lg text-slate-500 font-mono cursor-not-allowed min-h-[42px]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Account Email
                  </label>
                  <input
                    type="email"
                    disabled
                    value={currentUser.email}
                    className="w-full px-3.5 py-2.5 text-sm bg-slate-100 border border-slate-200 rounded-lg text-slate-500 cursor-not-allowed min-h-[42px]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Company / Organization
                  </label>
                  <div className="relative">
                    <Building className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={profileCompany}
                      onChange={(e) => setProfileCompany(e.target.value)}
                      placeholder="e.g. Acme Labs"
                      className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 min-h-[42px]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Country
                  </label>
                  <div className="relative">
                    <Globe className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={profileCountry}
                      onChange={(e) => setProfileCountry(e.target.value)}
                      placeholder="e.g. United States"
                      className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 min-h-[42px]"
                    />
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={isUpdating}
                className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg text-xs sm:text-sm transition-colors min-h-[44px] cursor-pointer"
              >
                {isUpdating ? 'Saving...' : 'Save Profile Changes'}
              </button>
            </form>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-6 sm:p-8 space-y-5">
            <h3 className="text-base font-bold text-slate-900 pb-3 border-b border-slate-100 flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-600" />
              <span>Browser-Stored Account</span>
            </h3>

            <div className="space-y-3 text-xs text-slate-600">
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-slate-900">Automatic Passwordless Access</p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Your customer dashboard is tied directly to this browser and your checkout profile—no password required.
                  </p>
                </div>
              </div>

              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg flex items-start gap-2.5">
                <Mail className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-slate-900">Email Delivery Backup</p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Every paid purchase also sends download links and a PDF invoice directly to your email inbox.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={signOut}
                className="w-full py-2.5 px-4 bg-white hover:bg-red-50 text-red-700 font-semibold rounded-lg text-xs border border-red-200 transition-colors min-h-[44px] cursor-pointer flex items-center justify-center gap-2"
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" />
                <span>Clear Browser Profile Data</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Invoice Modal */}
      {viewingOrder && (() => {
        const isPaid = String(viewingOrder.paymentStatus || '').toUpperCase() === 'PAID';
        const isDelivered = viewingOrder.deliveryStatus === 'DELIVERED' && viewingOrder.downloadStatus === 'AVAILABLE';
        const isFailed =
          String(viewingOrder.paymentStatus || '').toUpperCase() === 'FAILED' ||
          String(viewingOrder.status || '').toUpperCase() === 'FAILED';

        return (
          <Modal
            isOpen={!!viewingOrder}
            onClose={() => setViewingOrder(null)}
            title={`Order #${viewingOrder.orderNumber}`}
            maxWidth="md"
          >
            <div className="space-y-5">
              {isPaid ? (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-emerald-50 border border-emerald-200 rounded-lg">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">Payment Status</p>
                    <p className="text-sm font-bold text-emerald-950 truncate">COMPLETED & VERIFIED</p>
                  </div>
                  <div className="flex items-center gap-1.5 bg-white px-2.5 py-1 rounded-md border border-emerald-200 shrink-0 self-start sm:self-center">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    <span className="text-[11px] font-semibold text-emerald-700">PAID IN FULL</span>
                  </div>
                </div>
              ) : isFailed ? (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-rose-50 border border-rose-200 rounded-lg">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-rose-700">Payment Status</p>
                    <p className="text-sm font-bold text-rose-950 truncate">PAYMENT FAILED</p>
                  </div>
                  <div className="flex items-center gap-1.5 bg-white px-2.5 py-1 rounded-md border border-rose-200 shrink-0 self-start sm:self-center">
                    <AlertCircle className="w-3.5 h-3.5 text-rose-600" />
                    <span className="text-[11px] font-semibold text-rose-700">NOT PAID</span>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-amber-50 border border-amber-200 rounded-lg">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-700">Payment Status</p>
                    <p className="text-sm font-bold text-amber-950 truncate">PAYMENT PENDING</p>
                  </div>
                  <div className="flex items-center gap-1.5 bg-white px-2.5 py-1 rounded-md border border-amber-200 shrink-0 self-start sm:self-center">
                    <Clock className="w-3.5 h-3.5 text-amber-600" />
                    <span className="text-[11px] font-semibold text-amber-700">AWAITING PAYMENT</span>
                  </div>
                </div>
              )}

              {!isPaid && !isFailed && (
                <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-lg flex items-center gap-3 text-xs text-amber-800">
                  <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                  <span className="font-medium">Download and receipt unlock after SabPaisa confirms this payment.</span>
                </div>
              )}
              {isPaid && <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 space-y-1 tabular-nums">
                <p>Invoice: <strong>{viewingOrder.invoiceNumber || `INV-${viewingOrder.orderNumber}`}</strong></p>
                <p>Payment verified: {formatISTDate(viewingOrder.paymentVerifiedAt)}</p>
                <p>Digital access: {isDelivered ? `Delivered ${formatISTDate(viewingOrder.deliveredAt)}` : 'Preparing delivery'}</p>
                <p>Email: {viewingOrder.emailDelivery?.status === 'sent' ? 'Accepted by mail provider' : 'Pending or retrying'}</p>
              </div>}

              <div className="space-y-2.5">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Order Items
                </h4>
                <div className="divide-y divide-slate-100 bg-white rounded-lg border border-slate-200 overflow-hidden">
                  {viewingOrder.items.map((i: any, idx: number) => (
                    <div key={idx} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 text-sm truncate">{i.product.title}</p>
                        <p className="text-xs text-slate-500 mt-0.5 truncate tabular-nums">
                          Qty: {i.quantity || 1}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        {isPaid && isDelivered && (
                          <button
                            onClick={() => handleSecureDownload(i.productId, `${i.productSlug || 'product'}-v${i.version || '1.0'}.zip`)}
                            className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg text-xs transition-colors flex items-center gap-1.5 min-h-[38px] cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                            Download
                          </button>
                        )}
                        <span className="font-mono font-semibold text-slate-900 shrink-0 text-right text-sm tabular-nums">
                          ₹{(i.price * i.quantity).toFixed(2)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-4 bg-slate-50 rounded-lg border border-slate-200 space-y-2.5 tabular-nums">
                <div className="flex justify-between text-xs font-medium text-slate-600">
                  <span>Subtotal</span>
                  <span className="font-mono text-slate-900">₹{Number(viewingOrder.subtotal ?? viewingOrder.total).toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-xs font-medium text-slate-600">
                  <span>Tax (GST)</span>
                  <span className="font-mono text-slate-900">₹{Number(viewingOrder.tax || 0).toFixed(2)}</span>
                </div>
                <div className="pt-2.5 border-t border-slate-200 flex justify-between items-center">
                  <span className="text-sm font-bold text-slate-900">Total Amount</span>
                  <span className="text-lg font-bold text-slate-900 font-mono">₹{viewingOrder.total.toFixed(2)}</span>
                </div>
              </div>

              {isPaid && (
                <button
                  onClick={() => { void handleInvoiceDownload(viewingOrder); }}
                  className="w-full py-3 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-lg text-xs sm:text-sm transition-colors min-h-[44px] cursor-pointer"
                >
                  Print / Save PDF Receipt
                </button>
              )}
            </div>
          </Modal>
        );
      })()}
    </div>
  );
};
