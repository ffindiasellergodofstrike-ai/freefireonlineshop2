import React from 'react';

interface PriceProps {
  price: number;
  originalPrice?: number;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showDiscountBadge?: boolean;
  className?: string;
}

export const Price: React.FC<PriceProps> = ({
  price,
  originalPrice,
  size = 'md',
  showDiscountBadge = true,
  className = '',
}) => {
  const hasDiscount = originalPrice && originalPrice > price;
  const discountPercent = hasDiscount
    ? Math.round(((originalPrice - price) / originalPrice) * 100)
    : 0;

  const currentSizes = {
    sm: 'text-base font-bold text-slate-900 tabular-nums',
    md: 'text-xl font-bold text-slate-900 tabular-nums',
    lg: 'text-3xl font-bold text-slate-900 tabular-nums',
    xl: 'text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight tabular-nums',
  };

  const originalSizes = {
    sm: 'text-xs text-slate-400 tabular-nums',
    md: 'text-[13px] text-slate-400 tabular-nums',
    lg: 'text-sm text-slate-400 tabular-nums',
    xl: 'text-base text-slate-400 tabular-nums',
  };

  return (
    <div className={`inline-flex items-baseline gap-2.5 flex-wrap ${className}`}>
      <span className={currentSizes[size]}>₹{price.toLocaleString('en-IN')}</span>
      {hasDiscount && (
        <>
          <span
            className={`line-through font-medium ${originalSizes[size]}`}
            aria-label={`Original price: ₹${originalPrice.toLocaleString('en-IN')}`}
          >
            ₹{originalPrice.toLocaleString('en-IN')}
          </span>
          {showDiscountBadge && (
            <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-100 uppercase tracking-wide tabular-nums">
              {discountPercent}% OFF
            </span>
          )}
        </>
      )}
    </div>
  );
};
