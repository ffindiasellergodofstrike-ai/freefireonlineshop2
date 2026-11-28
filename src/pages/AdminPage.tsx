import React, { useState, useEffect } from 'react';
import { AdminLayout } from '../components/admin/AdminLayout';
import { AdminDashboardView } from '../components/admin/AdminDashboardView';
import { AdminProductsView } from '../components/admin/AdminProductsView';
import { AdminOrdersView } from '../components/admin/AdminOrdersView';
import { AdminCustomersView } from '../components/admin/AdminCustomersView';
import { AdminCouponsView } from '../components/admin/AdminCouponsView';
import { AdminService } from '../services/AdminService';
import { AuthService } from '../services/AuthService';
import { Loader2, Lock } from 'lucide-react';

export const AdminPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState('dashboard');
  const [loading, setLoading] = useState(true);
  const [adminUser, setAdminUser] = useState<any>(null);
  const [health, setHealth] = useState<any>(null);
  const [stats, setStats] = useState<any>(null);
  const [products, setProducts] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);

  const [loginId, setLoginId] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  const loadAdminData = async () => {
    setLoading(true);
    try {
      const authRes = await AdminService.verifyAdminMe();
      if (!authRes.success || !authRes.admin || authRes.admin.role !== 'admin') {
        setAdminUser(null);
        return;
      }
      setAdminUser(authRes.admin);
      setHealth(authRes.health);

      const [dashboardStats, productList, orderList, customerList] = await Promise.all([
        AdminService.getDashboardStats(),
        AdminService.getProducts(),
        AdminService.getOrders(),
        AdminService.getCustomers(),
      ]);

      if (dashboardStats.success) setStats(dashboardStats);
      setProducts(productList);
      setOrders(orderList);
      setCustomers(customerList);
    } catch {
      setAdminUser(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAdminData();
  }, []);

  const handleAdminSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoggingIn(true);
    try {
      const res = await AuthService.signIn(loginId.trim(), loginPassword);
      if (!res.success || !res.user) {
        setLoginError(res.message || 'Invalid administrator credentials.');
        return;
      }
      await loadAdminData();
      const verified = await AdminService.verifyAdminMe();
      if (!verified.success || verified.admin?.role !== 'admin') {
        setLoginError('Administrative privileges are required.');
      }
    } catch {
      setLoginError('Authentication failed.');
    } finally {
      setLoggingIn(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="flex flex-col items-center space-y-4">
          <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
          <p className="text-sm font-medium text-slate-500">Verifying administrative access...</p>
        </div>
      </div>
    );
  }

  if (!adminUser) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center px-4 py-12 bg-slate-50">
        <div className="w-full max-w-md bg-white rounded-xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900">Administrator Console</h1>
              <p className="text-xs text-slate-500">Sign in with your store administrator credentials</p>
            </div>
          </div>

          {loginError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 font-medium">
              {loginError}
            </div>
          )}

          <form onSubmit={handleAdminSignIn} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Admin Email</label>
              <input
                type="email"
                required
                value={loginId}
                onChange={(e) => setLoginId(e.target.value)}
                placeholder="admin@ffdigital.shop"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Password</label>
              <input
                type="password"
                required
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            <button
              type="submit"
              disabled={loggingIn}
              className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-semibold rounded-lg text-sm transition-colors cursor-pointer min-h-[44px]"
            >
              {loggingIn ? 'Verifying...' : 'Sign In to Admin Panel'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const handleLogout = async () => {
    AuthService.signOut();
    setAdminUser(null);
  };

  return (
    <AdminLayout
      activeTab={activeTab}
      onTabChange={setActiveTab}
      adminUser={adminUser}
      onLogout={handleLogout}
      products={products}
    >
      {activeTab === 'dashboard' && (
        <AdminDashboardView
          stats={stats}
          recentOrders={stats?.recentOrders || orders}
          recentAuditLogs={stats?.recentAuditLogs || []}
          health={health}
        />
      )}

      {activeTab === 'products' && (
        <AdminProductsView
          products={products}
          onRefresh={loadAdminData}
          onSaveProduct={AdminService.saveProduct}
          onDeleteProduct={AdminService.deleteProduct}
          onCloneProduct={AdminService.cloneProduct}
        />
      )}

      {activeTab === 'orders' && (
        <AdminOrdersView orders={orders} onRefresh={loadAdminData} />
      )}

      {activeTab === 'customers' && (
        <AdminCustomersView customers={customers} onRefresh={loadAdminData} />
      )}

      {activeTab === 'coupons' && (
        <AdminCouponsView />
      )}

      {activeTab === 'downloads' && (
        <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800">
          <h3 className="text-lg font-bold mb-4">Downloads & Purchase Access</h3>
          <p className="text-sm text-slate-500">Manage user download limits and active product access.</p>
        </div>
      )}

      {activeTab === 'audit' && (
        <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800">
          <h3 className="text-lg font-bold mb-4">Security Audit Logs</h3>
          <div className="space-y-3">
            {stats?.recentAuditLogs?.map((log: any) => (
              <div key={log.logId} className="p-3 bg-slate-50 dark:bg-slate-800/50 rounded-xl flex justify-between items-center text-xs">
                <div>
                  <span className="font-semibold text-blue-600 mr-2">{log.eventType}</span>
                  <span className="text-slate-400 font-mono">{log.requestId}</span>
                </div>
                <span className="text-slate-400">{new Date(log.timestamp).toLocaleString()}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'settings' && (
        <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
          <h3 className="text-lg font-bold">Store Settings</h3>
          <p className="text-sm text-slate-500">Configure global store details, payment environment, and maintenance mode.</p>
        </div>
      )}
    </AdminLayout>
  );
};
