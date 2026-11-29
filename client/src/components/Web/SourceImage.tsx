import React, { useState } from 'react';
import type { ReactNode } from 'react';

/** A blocked or unavailable thumbnail should not leave an empty image box. */
export default function SourceImage({
  src,
  alt,
  className,
  containerClassName,
  children,
}: {
  src: string;
  alt: string;
  className: string;
  containerClassName: string;
  children?: ReactNode;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (failedSrc === src) return null;
  return (
    <div className={containerClassName}>
      <img src={src} alt={alt} className={className} onError={() => setFailedSrc(src)} />
      {children}
    </div>
  );
}
