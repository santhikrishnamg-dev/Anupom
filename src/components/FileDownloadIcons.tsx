import React from 'react';

export interface FileIconProps extends React.SVGProps<SVGSVGElement> {
  size?: number | string;
  className?: string;
  title?: string;
}

/**
 * Exact high-contrast vector replica of the PDF Download Badge Icon
 * matching /public/assets/aistudio/image_e5d9e480.png:
 * - White page with rounded borders and top-right folded corner
 * - Dark slate/black contour
 * - Red stylized Acrobat ribbon motif
 * - Solid red bottom banner with bold "PDF" label
 * - Solid red downward download arrow with crisp white cutout outline
 */
export const PdfDownloadIcon: React.FC<FileIconProps> = ({
  size = 24,
  className = '',
  title = 'Download PDF',
  ...props
}) => {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 100 115"
      width={size}
      height={size}
      className={`shrink-0 inline-block align-middle transition-transform duration-200 group-hover:scale-105 ${className}`}
      fill="none"
      role="img"
      aria-label={title}
      {...props}
    >
      {title && <title>{title}</title>}
      <g>
        {/* Document Body Background */}
        <path
          d="M 22 10 L 50 10 L 74 34 L 74 84 C 74 88.5 70.5 92 66 92 L 20 92 C 15.5 92 12 88.5 12 84 L 12 18 C 12 13.5 15.5 10 20 10 Z"
          fill="#FFFFFF"
        />

        {/* Solid Red Bottom Banner ("PDF") */}
        <path
          d="M 12 60 L 74 60 L 74 84 C 74 88.5 70.5 92 66 92 L 20 92 C 15.5 92 12 88.5 12 84 Z"
          fill="#E11D48"
        />

        {/* "PDF" Text in Banner */}
        <text
          x="42"
          y="81.5"
          textAnchor="middle"
          fill="#FFFFFF"
          fontSize="17"
          fontWeight="900"
          fontFamily="system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
          letterSpacing="0.8"
        >
          PDF
        </text>

        {/* Acrobat Stylized Ribbon Curve in Red */}
        <g transform="translate(1, -1)">
          {/* Main outer ribbon */}
          <path
            d="M 42 22 C 39.5 27 35.5 32 30 36.5 C 24 41.5 20.5 46 22.5 50.5 C 24.5 54.5 30 52.5 35 46.5 C 38 43 40.5 39 42 35 C 43.5 39 46 43 49 46.5 C 54 52.5 59.5 54.5 61.5 50.5 C 63.5 46 60 41.5 54 36.5 C 48.5 32 44.5 27 42 22 Z"
            fill="#E11D48"
          />
          {/* Inner cutout left loop */}
          <path
            d="M 27 47.5 C 26 45 28.5 42 32.5 38.5 C 30 42.5 28.5 45.5 28 47.5 C 27.5 48 27.2 48 27 47.5 Z"
            fill="#FFFFFF"
          />
          {/* Inner cutout right loop */}
          <path
            d="M 57 47.5 C 56.8 48 56.5 48 56 47.5 C 55.5 45.5 54 42.5 51.5 38.5 C 55.5 42 58 45 57 47.5 Z"
            fill="#FFFFFF"
          />
          {/* Inner top peak cutout */}
          <path
            d="M 42 27 C 40.5 30.5 38.5 34 36.5 37 C 39.5 35 44.5 35 47.5 37 C 45.5 34 43.5 30.5 42 27 Z"
            fill="#FFFFFF"
          />
        </g>

        {/* Document Outer Contour Stroke */}
        <path
          d="M 20 10 L 50 10 L 74 34 L 74 84 C 74 88.5 70.5 92 66 92 L 20 92 C 15.5 92 12 88.5 12 84 L 12 18 C 12 13.5 15.5 10 20 10 Z"
          stroke="#1E293B"
          strokeWidth="4.5"
          strokeLinejoin="round"
          strokeLinecap="round"
          fill="none"
        />

        {/* Folded Dog-Ear Flap (Top Right) */}
        <path
          d="M 50 10 L 50 32 C 50 33 51 34 52 34 L 74 34"
          stroke="#1E293B"
          strokeWidth="4.5"
          strokeLinejoin="round"
          strokeLinecap="round"
          fill="#F8FAFC"
        />

        {/* Downward Download Arrow Badge (Bottom Right) with crisp white separation outline */}
        <path
          d="M 68 60 L 82 60 L 82 82 L 93 82 L 75 105 L 57 82 L 68 82 Z"
          fill="#E11D48"
          stroke="#FFFFFF"
          strokeWidth="4.5"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        {/* Subtle dark stroke on outermost boundary of arrow for pop on light bg */}
        <path
          d="M 68 60 L 82 60 L 82 82 L 93 82 L 75 105 L 57 82 L 68 82 Z"
          stroke="#1E293B"
          strokeWidth="1.2"
          strokeLinejoin="round"
          fill="none"
        />
      </g>
    </svg>
  );
};

/**
 * Exact high-contrast vector replica of the Excel / XLS Download Badge Icon
 * matching /public/assets/aistudio/image_e5d9e480.png:
 * - White page with rounded borders and top-right folded corner
 * - Dark slate/black contour
 * - Green 2x4 spreadsheet grid cells motif
 * - Solid green bottom banner with bold "XLS" label
 * - Solid green downward download arrow with crisp white cutout outline
 */
export const ExcelDownloadIcon: React.FC<FileIconProps> = ({
  size = 24,
  className = '',
  title = 'Download Excel',
  ...props
}) => {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 100 115"
      width={size}
      height={size}
      className={`shrink-0 inline-block align-middle transition-transform duration-200 group-hover:scale-105 ${className}`}
      fill="none"
      role="img"
      aria-label={title}
      {...props}
    >
      {title && <title>{title}</title>}
      <g>
        {/* Document Body Background */}
        <path
          d="M 22 10 L 50 10 L 74 34 L 74 84 C 74 88.5 70.5 92 66 92 L 20 92 C 15.5 92 12 88.5 12 84 L 12 18 C 12 13.5 15.5 10 20 10 Z"
          fill="#FFFFFF"
        />

        {/* Solid Green Bottom Banner ("XLS") */}
        <path
          d="M 12 60 L 74 60 L 74 84 C 74 88.5 70.5 92 66 92 L 20 92 C 15.5 92 12 88.5 12 84 Z"
          fill="#059669"
        />

        {/* "XLS" Text in Banner */}
        <text
          x="42"
          y="81.5"
          textAnchor="middle"
          fill="#FFFFFF"
          fontSize="17"
          fontWeight="900"
          fontFamily="system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
          letterSpacing="0.8"
        >
          XLS
        </text>

        {/* 2x4 Spreadsheet Grid Lines / Cells Motif in Green */}
        <g fill="#059669">
          {/* Column 1 (Left 4 Rows) */}
          <rect x="23" y="24" width="16" height="4.5" rx="1.5" />
          <rect x="23" y="32" width="16" height="4.5" rx="1.5" />
          <rect x="23" y="40" width="16" height="4.5" rx="1.5" />
          <rect x="23" y="48" width="16" height="4.5" rx="1.5" />

          {/* Column 2 (Right 4 Rows) */}
          <rect x="44" y="24" width="16" height="4.5" rx="1.5" />
          <rect x="44" y="32" width="16" height="4.5" rx="1.5" />
          <rect x="44" y="40" width="16" height="4.5" rx="1.5" />
          <rect x="44" y="48" width="16" height="4.5" rx="1.5" />
        </g>

        {/* Document Outer Contour Stroke */}
        <path
          d="M 20 10 L 50 10 L 74 34 L 74 84 C 74 88.5 70.5 92 66 92 L 20 92 C 15.5 92 12 88.5 12 84 L 12 18 C 12 13.5 15.5 10 20 10 Z"
          stroke="#1E293B"
          strokeWidth="4.5"
          strokeLinejoin="round"
          strokeLinecap="round"
          fill="none"
        />

        {/* Folded Dog-Ear Flap (Top Right) */}
        <path
          d="M 50 10 L 50 32 C 50 33 51 34 52 34 L 74 34"
          stroke="#1E293B"
          strokeWidth="4.5"
          strokeLinejoin="round"
          strokeLinecap="round"
          fill="#F8FAFC"
        />

        {/* Downward Download Arrow Badge (Bottom Right) with crisp white separation outline */}
        <path
          d="M 68 60 L 82 60 L 82 82 L 93 82 L 75 105 L 57 82 L 68 82 Z"
          fill="#059669"
          stroke="#FFFFFF"
          strokeWidth="4.5"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        {/* Subtle dark stroke on outermost boundary of arrow for pop on light bg */}
        <path
          d="M 68 60 L 82 60 L 82 82 L 93 82 L 75 105 L 57 82 L 68 82 Z"
          stroke="#1E293B"
          strokeWidth="1.2"
          strokeLinejoin="round"
          fill="none"
        />
      </g>
    </svg>
  );
};

export interface FileDownloadButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'pdf' | 'excel';
  label?: string;
  subLabel?: string;
  iconSize?: number | string;
  loading?: boolean;
  loadingLabel?: string;
  compact?: boolean;
}

/**
 * Reusable high-fidelity Download Button using the PDF or Excel badge icons
 */
export const FileDownloadButton: React.FC<FileDownloadButtonProps> = ({
  variant = 'pdf',
  label,
  subLabel,
  iconSize = 20,
  loading = false,
  loadingLabel,
  compact = false,
  className = '',
  disabled,
  title,
  children,
  ...props
}) => {
  const isPdf = variant === 'pdf';
  const defaultLabel = isPdf ? 'Download PDF' : 'Download Excel';
  const defaultLoading = isPdf ? 'Generating PDF...' : 'Generating Excel...';
  const displayLabel = loading ? (loadingLabel || defaultLoading) : (label || defaultLabel);
  const buttonTitle = title || (isPdf ? 'Download official PDF file' : 'Download formatted Excel (.xlsx) file');

  const baseStyle = isPdf
    ? 'bg-rose-950/40 hover:bg-rose-900/60 text-rose-100 border border-rose-500/40 hover:border-rose-400 shadow-rose-950/40'
    : 'bg-emerald-950/40 hover:bg-emerald-900/60 text-emerald-100 border border-emerald-500/40 hover:border-emerald-400 shadow-emerald-950/40';

  return (
    <button
      type="button"
      disabled={disabled || loading}
      title={buttonTitle}
      className={`group inline-flex items-center gap-2 rounded-xl font-bold text-xs shadow-md transition-all duration-200 disabled:opacity-50 disabled:pointer-events-none active:scale-95 ${
        compact ? 'px-2.5 py-1.5' : 'px-3.5 py-2'
      } ${baseStyle} ${className}`}
      {...props}
    >
      {loading ? (
        <span className="w-5 h-5 flex items-center justify-center">
          <svg className="animate-spin w-4 h-4 text-white" viewBox="0 0 24 24" fill="none">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
          </svg>
        </span>
      ) : isPdf ? (
        <PdfDownloadIcon size={iconSize} />
      ) : (
        <ExcelDownloadIcon size={iconSize} />
      )}

      {children ? (
        children
      ) : (
        <span className="flex flex-col text-left leading-tight">
          <span>{displayLabel}</span>
          {subLabel && <span className="text-[10px] opacity-75 font-normal">{subLabel}</span>}
        </span>
      )}
    </button>
  );
};
