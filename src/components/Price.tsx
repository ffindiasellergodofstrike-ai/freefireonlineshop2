import React from 'react';

interface PriceProps {
  price: number;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

export const Price: React.FC<PriceProps> = ({
  price,
  size = 'md',
  className = '',
}) => {
  const currentSizes = {
    sm: 'text-base font-bold text-slate-900 tabular-nums',
    md: 'text-xl font-bold text-slate-900 tabular-nums',
    lg: 'text-3xl font-bold text-slate-900 tabular-nums',
    xl: 'text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight tabular-nums',
  };

  return (
    <div className={`inline-flex items-baseline gap-2.5 flex-wrap ${className}`}>
      <span className={currentSizes[size]}>₹{price.toLocaleString('en-IN')}</span>
    </div>
  );
};
