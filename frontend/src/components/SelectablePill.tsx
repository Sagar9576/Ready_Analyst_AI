import React from 'react';

interface SelectablePillProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  selected: boolean;
  variant?: 'pill' | 'tab';
}

/**
 * Reusable Selected-State Button/Tab primitive.
 * Guarantees Forest Green (#174B3A) + White (#FFFFFF) when selected,
 * Sage/Transparent + Deep Ink (#35483D) when unselected, and #E3EAE3 hover.
 */
export const SelectablePill: React.FC<SelectablePillProps> = ({
  selected,
  variant = 'pill',
  className = '',
  children,
  ...rest
}) => {
  const base = variant === 'tab' ? 'ra-tab-item' : 'ra-pill';
  const active = variant === 'tab' ? 'ra-tab-item-active' : 'ra-pill-selected';
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={`${base} ${selected ? active : ''} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
};
