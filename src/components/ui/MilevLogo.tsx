import React, { useState } from 'react';
import { BRAND_ASSETS } from '../../assets/brandAssets';

interface MilevLogoProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export const MilevLogo: React.FC<MilevLogoProps> = ({ size = 'md', className = '' }) => {
  const [imgError, setImgError] = useState(false);

  const dims =
    size === 'sm' ? 'w-8 h-8' : size === 'lg' ? 'w-20 h-20' : 'w-10 h-10';

  return (
    <div
      className={`${dims} relative rounded-full overflow-hidden shrink-0 border border-amber-400/40 bg-[#060D1E] flex items-center justify-center shadow-sm ${className}`}
    >
      {!imgError ? (
        <img
          src={BRAND_ASSETS.emblem}
          alt="MILEV"
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <span className="font-bold text-amber-400 text-sm tracking-tight">M</span>
      )}
    </div>
  );
};
