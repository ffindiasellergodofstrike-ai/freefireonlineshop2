import React from 'react';
import { ShieldCheck, Zap, RefreshCw, PackageOpen } from 'lucide-react';
import { SearchBar } from '../components/SearchBar';
import { ProductCard } from '../components/ProductCard';
import { useProductCatalog } from '../hooks/useProductCatalog';

export const HomePage: React.FC = () => {
  const products = useProductCatalog();

  return (
    <div className="space-y-12 sm:space-y-16 pb-16">
      {/* Hero Section */}
      <section className="pt-10 pb-12 sm:pt-16 sm:pb-16 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto space-y-5">
            {/* Value Kicker */}
            <p className="text-xs font-semibold uppercase tracking-widest text-blue-600">
              Official Digital Products Store
            </p>

            {/* Main Headline */}
            <h1 className="text-3xl sm:text-5xl lg:text-6xl font-extrabold text-slate-900 tracking-tight leading-[1.1]">
              Build faster with{' '}
              <span className="text-blue-600">
                premium assets.
              </span>
            </h1>

            {/* Subtitle */}
            <p className="text-base sm:text-lg text-slate-600 max-w-2xl mx-auto leading-relaxed">
              Verified codebases, authorized digital resources, and lifetime maintenance updates for creators and developers.
            </p>

            {/* Hero Search Bar */}
            <div className="pt-3 max-w-2xl mx-auto">
              <SearchBar
                variant="hero"
                placeholder="Search products..."
              />
            </div>
          </div>
        </div>
      </section>

      {/* Main Products Grid */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-end justify-between gap-4 mb-6 pb-4 border-b border-slate-200">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
              Available Products
            </p>
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
              Products
            </h2>
          </div>
          {products.length > 0 && (
            <span className="text-xs sm:text-sm font-medium text-slate-500 tabular-nums">
              {products.length} {products.length === 1 ? 'Product' : 'Products'}
            </span>
          )}
        </div>

        {products.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6">
            {products.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        ) : (
          <div className="bg-white p-12 rounded-xl border border-slate-200 text-center space-y-3">
            <div className="w-12 h-12 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center mx-auto">
              <PackageOpen className="w-6 h-6" />
            </div>
            <h3 className="text-base font-semibold text-slate-900">No Products Listed Yet</h3>
            <p className="text-slate-500 text-sm max-w-md mx-auto">
              Jab aap products add karenge, toh wo yahan Homepage par show honge.
            </p>
          </div>
        )}
      </section>

      {/* Value Propositions */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 border-t border-slate-200">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
          {/* Left Column */}
          <div className="lg:col-span-4 space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-600">
              Store Guarantee
            </p>
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight leading-tight">
              Direct &amp; Authorized <br className="hidden sm:inline" />Digital Distribution
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              We focus on absolute legal compliance, certified authenticity, and automated delivery frameworks to offer the highest grade customer checkout experience.
            </p>
          </div>

          {/* Right Column */}
          <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 rounded-xl border border-slate-200 bg-white">
            {/* Box 1 */}
            <div className="p-6 space-y-3">
              <div className="w-9 h-9 rounded-lg bg-slate-100 text-blue-600 flex items-center justify-center">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">Authorized Goods</h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  We only distribute digital products that we are fully authorized to sell, ensuring complete licensing confidence and legal peace of mind.
                </p>
              </div>
            </div>

            {/* Box 2 */}
            <div className="p-6 space-y-3">
              <div className="w-9 h-9 rounded-lg bg-slate-100 text-blue-600 flex items-center justify-center">
                <Zap className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">Instant Delivery</h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Receive instant access to downloadable files, secure tokens, and documentation immediately upon payment verification.
                </p>
              </div>
            </div>

            {/* Box 3 */}
            <div className="p-6 space-y-3">
              <div className="w-9 h-9 rounded-lg bg-slate-100 text-blue-600 flex items-center justify-center">
                <RefreshCw className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">Maintenance &amp; Updates</h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Access maintenance releases, security patches, and future product enhancements directly from your account vault.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
