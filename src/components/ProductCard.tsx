import React from 'react';
import { Product } from '../types';
import { ProductImage } from './ProductImage';
import { Price } from './Price';
import { WishlistButton } from './WishlistButton';
import { useApp } from '../context/AppContext';

interface ProductCardProps {
  product: Product;
  variant?: 'grid' | 'list' | 'compact';
}

export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  variant = 'grid',
}) => {
  const { navigate, addToCart, cartItems } = useApp();
  const isInCart = cartItems.some((i) => i.product.id === product.id);
  const discountPercent = product.originalPrice && product.originalPrice > product.price
    ? Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100)
    : 0;

  const handleCardClick = () => {
    navigate('/product/:slug', { slug: product.slug });
  };

  const isList = variant === 'list';

  return (
    <div
      id={`product-card-${product.id}`}
      onClick={handleCardClick}
      className={`group bg-white rounded-xl border border-slate-200 hover:border-slate-300 hover:shadow-md transition-all duration-200 flex flex-col justify-between overflow-hidden cursor-pointer ${
        isList ? 'md:flex-row md:items-stretch' : ''
      }`}
    >
      {/* Product Visual Area */}
      <div className={`relative overflow-hidden bg-slate-100 ${isList ? 'md:w-72 shrink-0 border-b md:border-b-0 md:border-r border-slate-200' : 'w-full border-b border-slate-100'}`}>
        <ProductImage product={product} className="w-full aspect-[16/9] !rounded-none !border-0" />

        {/* Discount Badge - TOP-LEFT */}
        {discountPercent > 0 && (
          <div className="absolute top-3 left-3 z-10">
            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-red-600 text-white tracking-wide uppercase tabular-nums">
              {discountPercent}% OFF
            </span>
          </div>
        )}

        {/* Wishlist Button */}
        <div className="absolute top-3 right-3 z-10">
          <WishlistButton product={product} size="sm" />
        </div>
      </div>

      {/* Content Area */}
      <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between">
        <div>
          {/* Metadata Line */}
          {product.tags.length > 0 && (
            <p className="text-[11px] font-medium text-slate-500 uppercase tracking-wider truncate mb-1.5">
              {product.tags.slice(0, 2).join(' · ')}
            </p>
          )}

          {/* Title */}
          <h3 className="font-bold text-slate-900 text-base sm:text-lg leading-snug group-hover:text-blue-600 transition-colors line-clamp-2 mb-1.5 tracking-tight">
            {product.title}
          </h3>

          {/* Short Description */}
          <p className="text-xs sm:text-sm text-slate-600 line-clamp-2 mb-4 leading-relaxed">
            {product.shortDescription}
          </p>
        </div>

        {/* Footer: Price & Actions */}
        <div className="pt-3 border-t border-slate-100 flex flex-col gap-3">
          {/* Price line */}
          <div className="flex items-center justify-between gap-2">
            <Price price={product.price} originalPrice={product.originalPrice} size="sm" showDiscountBadge={false} />
            <span className="text-[11px] text-slate-500 font-medium whitespace-nowrap">Digital Delivery</span>
          </div>

          {/* Buy Now Button */}
          <button
            id={`buy-btn-${product.id}`}
            onClick={(e) => {
              e.stopPropagation();
              if (!isInCart) {
                addToCart(product, 1);
              }
              navigate('/checkout');
            }}
            className="w-full min-h-[40px] py-2 px-4 rounded-lg text-xs sm:text-sm font-semibold transition-colors flex items-center justify-center bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
            aria-label={`Buy ${product.title} now`}
          >
            Buy Now
          </button>
        </div>
      </div>
    </div>
  );
};
