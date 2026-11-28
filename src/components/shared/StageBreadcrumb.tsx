import React from 'react';
import { NavRetourIcon } from '../YonywoodBrandIcons';

export interface BreadcrumbItem {
  label: string;
  onClick?: () => void;
}

interface StageBreadcrumbProps {
  items: BreadcrumbItem[];
  rightSlot?: React.ReactNode;
  className?: string;
}

export const StageBreadcrumb: React.FC<StageBreadcrumbProps> = ({
  items,
  rightSlot,
  className = ''
}) => {
  if (items.length === 0) return null;

  const ancestors = items.slice(0, -1);
  const current = items[items.length - 1];

  return (
    <div
      className={`relative flex items-center justify-between h-8 sm:h-10 shrink-0 gap-2 mb-0.5 sm:mb-1 ${className}`}
    >
      <nav
        aria-label="Fil d'Ariane"
        className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1 h-full overflow-hidden"
      >
        {ancestors.map((item, idx) => (
          <React.Fragment key={`${item.label}-${idx}`}>
            {item.onClick ? (
              <button
                type="button"
                onClick={item.onClick}
                className="font-normal text-[#2A1A14]/70 hover:text-[#2A1A14] transition-colors cursor-pointer flex items-center gap-1.5 group py-1 shrink-0 min-h-[36px]"
                title={`Revenir à ${item.label}`}
              >
                {idx === 0 && (
                  <span className="w-6 h-6 rounded-lg bg-[#2A1A14] group-hover:bg-[#9C432A] text-[#FBF8F4] flex items-center justify-center transition-colors shrink-0 shadow-xs">
                    <NavRetourIcon className="w-3.5 h-3.5 text-[#FBF8F4]" strokeWidth={2.1} />
                  </span>
                )}
                <span className="text-[11px] sm:text-sm font-medium whitespace-nowrap">
                  {item.label}
                </span>
              </button>
            ) : (
              <span className="text-[11px] sm:text-sm font-medium text-[#2A1A14]/70 whitespace-nowrap py-1 shrink-0">
                {item.label}
              </span>
            )}
            <span className="text-[#2A1A14]/35 font-light text-xs shrink-0" aria-hidden="true">
              ›
            </span>
          </React.Fragment>
        ))}

        <div className="relative flex items-center h-full min-w-0">
          <span className="font-editorial text-xs sm:text-sm md:text-base font-semibold text-[#2A1A14] tracking-normal leading-none whitespace-nowrap pr-2 select-none truncate">
            {current.label}
          </span>
          <div className="absolute left-0 -bottom-1.5 w-8 h-0.5 bg-[#9C432A] rounded-full" />
        </div>
      </nav>

      {rightSlot && (
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">{rightSlot}</div>
      )}
    </div>
  );
};
