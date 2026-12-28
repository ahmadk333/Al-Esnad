import { resolveLogoUrl } from '../utils/branding';

interface BrandLogoProps {
  logoUrl?: string;
  alt?: string;
  className?: string;
}

export function BrandLogo({ logoUrl, alt = 'Al Esnad Transportation', className = 'h-9 w-auto object-contain' }: BrandLogoProps) {
  return (
    <img
      src={resolveLogoUrl(logoUrl)}
      alt={alt}
      decoding="sync"
      draggable={false}
      className={className}
    />
  );
}
