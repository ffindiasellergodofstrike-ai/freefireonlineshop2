import React from 'react';
import { Heart } from 'lucide-react';
import { Product } from '../types';
import { useApp } from '../context/AppContext';

interface WishlistButtonProps {
  product: Product;
  size?: 'sm' | 'md' | 'lg';
  showLabel?: boolean;
  className?: string;
}

export const WishlistButton: React.FC<WishlistButtonProps> = ({
  product,
  size = 'md',
  showLabel = false,
  className = '',
}) => {
  const { isInWishlist, toggleWishlist } = useApp();
  const isSaved = isInWishlist(product.id);

  const iconSizes = {
    sm: 'w-4 h-4',
    md: 'w-5 h-5',
    lg: 'w-6 h-6',
  };

  const buttonPaddings = {
    sm: 'p-1.5 text-xs',
    md: 'p-2.5 text-sm',
    lg: 'p-3 text-base',
  };

  return (
    <button
      id={`wishlist-btn-${product.id}`}
      onClick={(e) => {
        e.stopPropagation();
        toggleWishlist(product);
      }}
      aria-label={isSaved ? `Remove ${product.title} from wishlist` : `Add ${product.title} to wishlist`}
      className={`inline-flex items-center justify-center gap-2 rounded-lg transition-colors border cursor-pointer ${
        isSaved
          ? 'bg-rose-50 border-rose-200 text-rose-600 hover:bg-rose-100 shadow-xs'
          : 'bg-white border-slate-200 text-slate-600 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50/60 shadow-xs'
      } ${buttonPaddings[size]} ${className}`}
    >
      <Heart
        className={`${iconSizes[size]} ${
          isSaved ? 'fill-rose-500 text-rose-500' : 'text-slate-500'
        }`}
      />
      {showLabel && (
        <span className="font-semibold">{isSaved ? 'Saved in Wishlist' : 'Add to Wishlist'}</span>
      )}
    </button>
  );
};
