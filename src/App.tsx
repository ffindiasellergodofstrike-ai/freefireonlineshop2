import React, { useEffect } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { ToastProvider } from './context/ToastContext';
import { Header } from './components/Header';
import { MobileMenu } from './components/MobileMenu';
import { Footer } from './components/Footer';
import { QuickSearchModal } from './components/QuickSearchModal';
import { motion, AnimatePresence } from 'motion/react';
import { Flame } from 'lucide-react';

// Pages
import { HomePage } from './pages/HomePage';
import { ProductsPage } from './pages/ProductsPage';
import { ProductDetailsPage } from './pages/ProductDetailsPage';
import { CategoryPage } from './pages/CategoryPage';
import { SearchPage } from './pages/SearchPage';
import { CartPage } from './pages/CartPage';
import { WishlistPage } from './pages/WishlistPage';
import { CheckoutPage } from './pages/CheckoutPage';
import { AccountPage } from './pages/AccountPage';
import { AboutPage } from './pages/AboutPage';
import { ContactPage } from './pages/ContactPage';
import { FAQPage } from './pages/FAQPage';
import { LegalPoliciesPage } from './pages/LegalPoliciesPage';
import { PolicyDetailsPage } from './pages/policies/PolicyDetailsPage';
import { AdminPage } from './pages/AdminPage';

const AppContent: React.FC = () => {
  const { currentPath, pathParams, isNavigating } = useApp();

  // Scroll to top on route change
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [currentPath, pathParams]);

  // Route Resolver
  const renderCurrentPage = () => {
    if (currentPath.startsWith('/product/')) {
      return <ProductDetailsPage />;
    }
    if (currentPath.startsWith('/category/')) {
      return <CategoryPage />;
    }
    if (currentPath.startsWith('/policies/')) {
      const slug = currentPath.substring('/policies/'.length);
      return <PolicyDetailsPage slug={slug} />;
    }

    switch (currentPath) {
      case '/':
        return <HomePage />;
      case '/products':
        return <ProductsPage />;
      case '/search':
        return <SearchPage />;
      case '/cart':
        return <CartPage />;
      case '/wishlist':
        return <WishlistPage />;
      case '/checkout':
        return <CheckoutPage />;
      case '/login':
      case '/register':
      case '/forgot-password':
        return <ProductsPage />;
      case '/account':
      case '/account/orders':
      case '/account/downloads':
      case '/account/settings':
        return <AccountPage />;
      case '/about':
        return <AboutPage />;
      case '/contact':
        return <ContactPage />;
      case '/faq':
        return <FAQPage />;
      case '/terms':
        return <PolicyDetailsPage slug="terms" />;
      case '/privacy':
        return <PolicyDetailsPage slug="privacy" />;
      case '/refund':
        return <PolicyDetailsPage slug="refund" />;
      case '/policies':
        return <LegalPoliciesPage />;
      case '/admin':
        return <AdminPage />;
      default:
        return <HomePage />;
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 font-sans antialiased selection:bg-blue-600 selection:text-white w-full max-w-full overflow-x-hidden">
      {/* Header */}
      <Header />

      {/* Main Page Body */}
      <main className="flex-1">
        {renderCurrentPage()}
      </main>

      {/* Footer */}
      <Footer />

      {/* Overlays & Modals */}
      <MobileMenu />
      <QuickSearchModal />

      {/* Minimal Navigation Loader */}
      <AnimatePresence>
        {isNavigating && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="fixed inset-0 z-50 bg-slate-950/35 flex flex-col items-center justify-center p-4 select-none pointer-events-auto"
          >
            <div className="bg-white border border-slate-200 rounded-xl px-5 py-4 shadow-lg flex items-center gap-3">
              <div className="w-5 h-5 rounded-full border-2 border-slate-200 border-t-blue-600 animate-spin" />
              <span className="text-xs font-semibold text-slate-700">Loading page…</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default function App() {
  return (
    <ToastProvider>
      <AppProvider>
        <AppContent />
      </AppProvider>
    </ToastProvider>
  );
}
