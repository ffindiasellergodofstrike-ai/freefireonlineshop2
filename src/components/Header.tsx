import React, { useState, useRef, useEffect } from 'react';
import {
  Search,
  ShoppingCart,
  Heart,
  User as UserIcon,
  ChevronDown,
  Menu,
  LayoutTemplate,
  Code2,
  Wrench,
  Download,
  PlayCircle,
  FolderArchive,
  Flame,
  ArrowRight,
  LogOut,
  FolderDown,
  Package,
  Lock as LockIcon,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { CATEGORIES } from '../data/products';

export const Header: React.FC = () => {
  const {
    currentPath,
    navigate,
    cartCount,
    wishlistCount,
    currentUser,
    hasDashboardAccess,
    signOut,
    setIsMobileMenuOpen,
    setIsQuickSearchOpen,
  } = useApp();

  const [isCategoryDropdownOpen, setIsCategoryDropdownOpen] = useState(false);
  const [isUserDropdownOpen, setIsUserDropdownOpen] = useState(false);
  const categoryDropdownRef = useRef<HTMLDivElement>(null);
  const userDropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdowns on click outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (categoryDropdownRef.current && !categoryDropdownRef.current.contains(e.target as Node)) {
        setIsCategoryDropdownOpen(false);
      }
      if (userDropdownRef.current && !userDropdownRef.current.contains(e.target as Node)) {
        setIsUserDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const getCatIcon = (iconName: string) => {
    switch (iconName) {
      case 'Code2':
        return Code2;
      case 'Wrench':
        return Wrench;
      case 'Download':
        return Download;
      case 'PlayCircle':
        return PlayCircle;
      case 'FolderArchive':
        return FolderArchive;
      default:
        return LayoutTemplate;
    }
  };

  const isCurrent = (path: string) => {
    if (path === '/' && currentPath === '/') return true;
    if (path !== '/' && currentPath.startsWith(path)) return true;
    return false;
  };

  return (
    <header className="sticky top-0 z-40 bg-white border-b border-slate-200">
      {/* Main Navigation Bar */}
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16 gap-2 sm:gap-6">
          {/* Logo */}
          <div className="flex items-center gap-3 sm:gap-8 min-w-0">
            <button
              id="header-logo-btn"
              onClick={() => navigate('/')}
              className="flex items-center gap-2.5 focus:outline-none group text-left min-w-0 shrink-0 cursor-pointer"
              aria-label="FFDigital Home"
            >
              <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-blue-600 flex items-center justify-center shrink-0">
                <Flame className="w-4 h-4 sm:w-5 sm:h-5 text-amber-300 fill-amber-400" />
              </div>
              <span className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 leading-none">
                FF<span className="text-blue-600">Digital</span>
              </span>
            </button>

            {/* Desktop Navigation Links */}
            <nav className="hidden lg:flex items-center gap-6 text-sm font-medium">
              <button
                id="nav-home"
                onClick={() => navigate('/')}
                className={`py-5 border-b-2 transition-colors cursor-pointer ${
                  isCurrent('/') ? 'text-blue-600 border-blue-600 font-semibold' : 'text-slate-600 border-transparent hover:text-slate-900'
                }`}
              >
                Home
              </button>

              <button
                id="nav-products"
                onClick={() => navigate('/products')}
                className={`py-5 border-b-2 transition-colors cursor-pointer ${
                  isCurrent('/products') ? 'text-blue-600 border-blue-600 font-semibold' : 'text-slate-600 border-transparent hover:text-slate-900'
                }`}
              >
                All Products
              </button>

              <button
                id="nav-about"
                onClick={() => navigate('/about')}
                className={`py-5 border-b-2 transition-colors cursor-pointer ${
                  isCurrent('/about') ? 'text-blue-600 border-blue-600 font-semibold' : 'text-slate-600 border-transparent hover:text-slate-900'
                }`}
              >
                About
              </button>

              <button
                id="nav-policies"
                onClick={() => navigate('/policies')}
                className={`py-5 border-b-2 transition-colors cursor-pointer ${
                  isCurrent('/policies') ? 'text-blue-600 border-blue-600 font-semibold' : 'text-slate-600 border-transparent hover:text-slate-900'
                }`}
              >
                Policies
              </button>

              <button
                id="nav-contact"
                onClick={() => navigate('/contact')}
                className={`py-5 border-b-2 transition-colors cursor-pointer ${
                  isCurrent('/contact') ? 'text-blue-600 border-blue-600 font-semibold' : 'text-slate-600 border-transparent hover:text-slate-900'
                }`}
              >
                Contact
              </button>
            </nav>
          </div>

          {/* Right Action Icons: Search, Wishlist, Cart, Account */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Quick Search Button */}
            <button
              id="header-search-trigger-btn"
              onClick={() => setIsQuickSearchOpen(true)}
              className="flex items-center gap-2 min-h-[40px] p-2 sm:px-3 sm:py-2 rounded-lg text-slate-600 bg-slate-50 hover:bg-slate-100 hover:text-slate-900 border border-slate-200 text-xs font-medium transition-colors cursor-pointer"
              aria-label="Open Search (Cmd+K)"
            >
              <Search className="w-4 h-4 text-slate-500 shrink-0" />
              <span className="hidden md:inline">Search...</span>
              <kbd className="hidden lg:inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-mono text-slate-500 bg-white border border-slate-200 rounded">
                ⌘K
              </kbd>
            </button>

            {/* Wishlist Button */}
            <button
              id="header-wishlist-btn"
              onClick={() => navigate('/wishlist')}
              className="relative min-w-[40px] min-h-[40px] p-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors flex items-center justify-center cursor-pointer"
              aria-label={`Wishlist with ${wishlistCount} items`}
            >
              <Heart className="w-4 h-4 sm:w-5 sm:h-5" />
              {wishlistCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {wishlistCount}
                </span>
              )}
            </button>

            {/* Cart Button */}
            <button
              id="header-cart-btn"
              onClick={() => navigate('/cart')}
              className="relative min-w-[40px] min-h-[40px] p-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors flex items-center justify-center cursor-pointer"
              aria-label={`Shopping cart with ${cartCount} items`}
            >
              <ShoppingCart className="w-4 h-4 sm:w-5 sm:h-5" />
              {cartCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-blue-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {cartCount}
                </span>
              )}
            </button>

            {/* Customer Account / Dashboard Dropdown (created automatically after purchase) */}
            {hasDashboardAccess && currentUser && (
              <div ref={userDropdownRef} className="relative">
                <button
                  id="header-account-btn"
                  onClick={() => setIsUserDropdownOpen((prev) => !prev)}
                  className="flex items-center gap-1.5 min-h-[40px] px-1.5 py-1 rounded-lg hover:bg-slate-100 transition-colors focus:outline-none cursor-pointer"
                  aria-label="Customer Dashboard menu"
                >
                  <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-slate-900 text-white font-semibold text-xs flex items-center justify-center shrink-0">
                    {currentUser.name.charAt(0).toUpperCase()}
                  </div>
                  <span className="hidden xl:inline text-xs font-semibold text-slate-800 max-w-[100px] truncate">
                    {currentUser.name}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400 hidden sm:inline" />
                </button>

                {/* User Dropdown */}
                {isUserDropdownOpen && (
                  <div className="absolute right-0 top-full mt-2 w-64 bg-white rounded-xl border border-slate-200 shadow-lg p-1.5 z-50">
                    <div className="px-3 py-2.5 bg-slate-50 rounded-lg mb-1.5 border border-slate-100">
                      <p className="text-xs font-semibold text-slate-900 truncate">{currentUser.name}</p>
                      <p className="text-[11px] text-slate-500 truncate mt-0.5">{currentUser.email}</p>
                    </div>

                    <div className="space-y-0.5">
                      <button
                        onClick={() => {
                          setIsUserDropdownOpen(false);
                          navigate('/account');
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-lg transition-colors text-left"
                      >
                        <UserIcon className="w-4 h-4 text-slate-400" />
                        <span>Account Dashboard</span>
                      </button>
                      <button
                        onClick={() => {
                          setIsUserDropdownOpen(false);
                          navigate('/account/orders');
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-lg transition-colors text-left"
                      >
                        <Package className="w-4 h-4 text-slate-400" />
                        <span>My Orders</span>
                      </button>
                      <button
                        onClick={() => {
                          setIsUserDropdownOpen(false);
                          navigate('/account/downloads');
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-lg transition-colors text-left"
                      >
                        <FolderDown className="w-4 h-4 text-slate-400" />
                        <span>My Downloads</span>
                      </button>
                      {currentUser.email === 'ff.india.seller.god.of.strike@gmail.com' && (
                        <button
                          onClick={() => {
                            setIsUserDropdownOpen(false);
                            navigate('/admin');
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-bold text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors text-left"
                        >
                          <LockIcon className="w-4 h-4 text-indigo-500" />
                          <span>Admin System</span>
                        </button>
                      )}
                    </div>

                    {currentUser.role === 'admin' && (
                      <div className="border-t border-slate-100 mt-2 pt-1">
                        <button
                          onClick={() => {
                            setIsUserDropdownOpen(false);
                            signOut();
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50 rounded-lg transition-colors text-left"
                        >
                          <LogOut className="w-4 h-4" />
                          <span>Admin Sign Out</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Mobile Hamburger Menu */}
            <button
              id="mobile-menu-toggle-btn"
              onClick={() => setIsMobileMenuOpen(true)}
              className="lg:hidden min-w-[40px] min-h-[40px] p-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors flex items-center justify-center"
              aria-label="Open mobile navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
          </div>
        </div>
      </div>
    </header>
  );
};
