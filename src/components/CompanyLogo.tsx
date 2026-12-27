import React, { useState, useContext } from 'react';
import { COMPANY_LOGO_URL, COMPANY_LOGO_DATA_URL } from './companyLogoData';
import { HRContext } from '../context/HRContext';

export { COMPANY_LOGO_URL, COMPANY_LOGO_DATA_URL };

export const SVG_LOGO_DATA_URL = COMPANY_LOGO_DATA_URL;

interface CompanyLogoProps {
  src?: string;
  className?: string;
  size?: number;
  alt?: string;
  shape?: 'circle' | 'rounded' | 'square';
  forceVector?: boolean;
}

export const CompanyLogo: React.FC<CompanyLogoProps> = ({ 
  src,
  className = "w-10 h-10", 
  size = 40,
  alt = "Anupom Trading & Contracting Company Logo",
  shape = 'rounded',
  forceVector = false
}) => {
  const [hasError, setHasError] = useState(false);
  const hrContext = useContext(HRContext);
  const effectiveLogoSrc = src || hrContext?.company?.logo || hrContext?.company?.logoUrl || COMPANY_LOGO_DATA_URL || COMPANY_LOGO_URL;

  React.useEffect(() => {
    setHasError(false);
  }, [effectiveLogoSrc]);

  const shapeClasses = shape === 'circle' 
    ? 'rounded-full' 
    : shape === 'square' 
    ? 'rounded-none' 
    : 'rounded-2xl';

  return (
    <div 
      className={`erp-company-logo relative inline-flex items-center justify-center overflow-hidden shrink-0 bg-white shadow-sm border border-slate-300/80 p-1 ${shapeClasses} ${className}`}
      style={{ width: size, height: size }}
    >
      {!hasError && !forceVector && effectiveLogoSrc ? (
        <img
          src={effectiveLogoSrc}
          alt={alt}
          width={size}
          height={size}
          crossOrigin="anonymous"
          referrerPolicy="no-referrer"
          onError={() => setHasError(true)}
          className="w-full h-full object-contain filter drop-shadow-sm"
          loading="eager"
        />
      ) : (
        /* Neutral ATC Placeholder Monogram (until company logo is uploaded in Company Settings) */
        <svg
          viewBox="0 0 120 120"
          width={size}
          height={size}
          className="w-full h-full"
          xmlns="http://www.w3.org/2000/svg"
          role="img"
          aria-label="ATC"
        >
          <rect x="6" y="6" width="108" height="108" rx="18" fill="#0F294A" />
          <text
            x="60"
            y="69"
            textAnchor="middle"
            fontFamily="Arial, Helvetica, sans-serif"
            fontSize="36"
            fontWeight="700"
            letterSpacing="2"
            fill="#FFFFFF"
          >
            ATC
          </text>
        </svg>
      )}
    </div>
  );
};
