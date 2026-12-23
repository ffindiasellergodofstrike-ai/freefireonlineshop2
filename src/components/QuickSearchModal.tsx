import React, { useState, useEffect } from 'react';
import { Search, X, Code2, FileCode, LayoutTemplate, Wrench, GraduationCap, ArrowRight, Tag } from 'lucide-react';
import { Modal } from './Modal';
import { useApp } from '../context/AppContext';
import { ProductService } from '../services/ProductService';
import { Product } from '../types';
import { useProductCatalog } from '../hooks/useProductCatalog';

export const QuickSearchModal: React.FC = () => {
  const catalog = useProductCatalog();
  const { isQuickSearchOpen, setIsQuickSearchOpen, navigate } = useApp();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Product[]>([]);

  useEffect(() => {
    if (query.trim().length > 0) {
      const res = ProductService.searchProducts({ query: query.trim() });
      setResults(res.products.slice(0, 6));
    } else {
      setResults(ProductService.getFeaturedProducts().slice(0, 4));
    }
  }, [query, catalog]);

  const handleSelect = (slug: string) => {
    setIsQuickSearchOpen(false);
    setQuery('');
    navigate('/product/:slug', { slug });
  };

  const handleSearchAll = () => {
    setIsQuickSearchOpen(false);
    const q = query.trim();
    setQuery('');
    navigate('/search', undefined, q ? { q } : undefined);
  };

  const getCatIcon = (cat: string) => {
    switch (cat) {
      case 'php-scripts':
        return Code2;
      case 'source-code':
        return FileCode;
      case 'templates':
        return LayoutTemplate;
      case 'tools':
        return Wrench;
      case 'courses':
        return GraduationCap;
      default:
        return Tag;
    }
  };

  return (
    <Modal
      isOpen={isQuickSearchOpen}
      onClose={() => setIsQuickSearchOpen(false)}
      maxWidth="2xl"
    >
      <div className="space-y-4">
        {/* Search Header */}
        <div className="relative flex items-center group">
          <Search className="w-5 h-5 text-slate-400 absolute left-3.5 pointer-events-none shrink-0" />
          <input
            type="text"
            placeholder="Search products..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSearchAll();
            }}
            autoFocus
            className="w-full pl-11 pr-11 py-3 text-base bg-slate-50 rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500 focus:bg-white text-slate-900 placeholder-slate-400 font-medium transition-colors"
          />
          {query && (
            <button
              onClick={() => setQuery('')}
              className="absolute right-2 p-2 text-slate-400 hover:text-slate-600 rounded-lg min-w-[44px] min-h-[44px] flex items-center justify-center shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Quick Category Chips */}
        {ProductService.getCategories().length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-hide -mx-1 px-1">
            <span className="text-[11px] text-slate-500 font-semibold uppercase tracking-wider whitespace-nowrap shrink-0">Filters:</span>
            {ProductService.getCategories().map((c) => (
              <button
                key={c.id}
                onClick={() => {
                  setIsQuickSearchOpen(false);
                  navigate('/category/:slug', { slug: c.slug });
                }}
                className="px-2.5 py-1 rounded-md bg-slate-100 hover:bg-blue-600 hover:text-white text-slate-700 transition-colors whitespace-nowrap font-medium text-xs shrink-0 border border-slate-200 hover:border-blue-600 min-h-[32px] flex items-center cursor-pointer"
              >
                {c.name}
              </button>
            ))}
          </div>
        )}

        {/* Search Results List */}
        <div className="space-y-1 max-h-80 overflow-y-auto pt-2">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
            {query.trim() ? `Search Results (${results.length})` : 'Featured Products'}
          </p>

          {results.length === 0 ? (
            <div className="text-center py-8 text-slate-500 text-sm">
              No products match "{query}". Try another keyword or browse categories.
            </div>
          ) : (
            results.map((item) => {
              const Icon = getCatIcon(item.category);
              return (
                  <div
                    key={item.id}
                    onClick={() => handleSelect(item.slug)}
                    className="grid grid-cols-[minmax(0,1fr)_auto] gap-4 sm:flex sm:justify-between items-center p-2.5 hover:bg-slate-50 rounded-lg cursor-pointer transition-colors group border border-transparent hover:border-slate-200 min-h-[60px]"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-10 h-10 rounded-lg bg-slate-900 text-blue-400 flex items-center justify-center shrink-0">
                        <Icon className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <h4 className="text-sm font-semibold text-slate-900 truncate group-hover:text-blue-600">
                          {item.title}
                        </h4>
                        <p className="text-xs text-slate-500 truncate max-w-full">
                          {item.shortDescription}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5 pl-3 shrink-0">
                      <span className="text-sm font-bold text-slate-900 tabular-nums">₹{item.price.toLocaleString('en-IN')}</span>
                      <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-blue-600 transition-colors" />
                    </div>
                  </div>
              );
            })
          )}
        </div>

        {/* Modal Footer */}
        <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
          <div className="flex items-center gap-3">
            <span>Press <kbd className="px-1.5 py-0.5 rounded bg-slate-100 border text-[10px] font-mono">ESC</kbd> to exit</span>
            <span><kbd className="px-1.5 py-0.5 rounded bg-slate-100 border text-[10px] font-mono">ENTER</kbd> to search</span>
          </div>
          <button
            onClick={handleSearchAll}
            className="text-blue-600 hover:text-blue-700 font-semibold"
          >
            View Full Search Page →
          </button>
        </div>
      </div>
    </Modal>
  );
};
