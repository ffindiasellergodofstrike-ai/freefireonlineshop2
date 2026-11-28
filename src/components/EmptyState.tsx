import React from 'react';
import { LucideIcon, Search, ShoppingCart, Heart, FileQuestion, ArrowRight } from 'lucide-react';
import { useApp } from '../context/AppContext';

interface EmptyStateProps {
  type?: 'search' | 'cart' | 'wishlist' | 'orders' | 'generic';
  title: string;
  description: string;
  actionText?: string;
  actionPath?: string;
  onAction?: () => void;
  customIcon?: LucideIcon;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  type = 'generic',
  title,
  description,
  actionText = 'Browse All Products',
  actionPath = '/products',
  onAction,
  customIcon,
}) => {
  const { navigate } = useApp();

  const getIcon = () => {
    if (customIcon) return customIcon;
    switch (type) {
      case 'search':
        return Search;
      case 'cart':
        return ShoppingCart;
      case 'wishlist':
        return Heart;
      case 'orders':
        return FileQuestion;
      default:
        return FileQuestion;
    }
  };

  const Icon = getIcon();

  return (
    <div className="flex flex-col items-center justify-center text-center p-6 sm:p-10 bg-white rounded-xl border border-slate-200 max-w-lg mx-auto my-4 sm:my-8">
      <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-blue-600 mb-5 shrink-0">
        <Icon className="w-7 h-7 sm:w-8 sm:h-8" />
      </div>
      <div className="min-w-0 px-2">
        <h3 className="text-lg sm:text-xl font-bold text-slate-900 mb-2">{title}</h3>
        <p className="text-xs sm:text-sm text-slate-600 max-w-sm mb-6 leading-relaxed mx-auto">{description}</p>
      </div>
      <button
        id="empty-state-action-btn"
        onClick={() => {
          if (onAction) onAction();
          else if (actionPath) navigate(actionPath);
        }}
        className="inline-flex items-center justify-center gap-2 px-5 py-3 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg text-sm transition-colors w-full sm:w-auto min-h-[44px] cursor-pointer"
      >
        <span>{actionText}</span>
        <ArrowRight className="w-4 h-4" />
      </button>
    </div>
  );
};
