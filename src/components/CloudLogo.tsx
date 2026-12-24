interface CloudLogoProps {
  className?: string;
  variant?: 'mark' | 'tile';
}

export function CloudLogo({ className = 'w-6 h-6', variant = 'mark' }: CloudLogoProps) {
  if (variant === 'tile') {
    return (
      <span
        className={`inline-flex items-center justify-center rounded-xl bg-blue-700 text-white shadow-xs shrink-0 ${className}`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className="w-[58%] h-[58%]" fill="none">
          <path
            d="M6.8 16.5h10.3a3.6 3.6 0 0 0 .55-7.16A4.9 4.9 0 0 0 8.2 8.7a3.9 3.9 0 0 0-1.4 7.8Z"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
    );
  }

  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M6.8 16.5h10.3a3.6 3.6 0 0 0 .55-7.16A4.9 4.9 0 0 0 8.2 8.7a3.9 3.9 0 0 0-1.4 7.8Z"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
