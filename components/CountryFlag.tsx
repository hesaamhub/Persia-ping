'use client';

import React from 'react';
import { Shield } from 'lucide-react';

const SUPPORTED_FLAG_CODES = new Set([
  'de',
  'se',
  'nl',
  'fi',
  'gb',
  'fr',
  'us',
  'tr',
  'ch',
  'at',
  'ca',
  'sg',
]);

interface CountryFlagProps {
  code: string;
  alt: string;
  shape?: 'circle' | 'rect';
  size?: number;
  className?: string;
}

/**
 * Official vector flag renderer backed by local 4:3 SVG assets in /public/flags/.
 * Uses flex/block geometry with zero inline baseline descender offset so circular
 * and rectangular flags fill their containers dead-center edge-to-edge.
 * Never uses emoji characters and never renders an Iran flag (Hard Rule §0/§5).
 */
export function CountryFlag({
  code,
  alt,
  shape = 'circle',
  size = 44,
  className = '',
}: CountryFlagProps) {
  const normalized = code.trim().toLowerCase();
  const width = shape === 'circle' ? size : Math.round(size * 1.3333);
  const height = size;

  if (normalized === 'ir' || !SUPPORTED_FLAG_CODES.has(normalized)) {
    return (
      <span
        aria-label={alt}
        style={{ width, height }}
        className={`inline-flex items-center justify-center align-middle leading-none shrink-0 bg-gradient-to-br from-[#1772FF] to-[#4FB4FF] text-white ${
          shape === 'circle' ? 'rounded-full' : 'rounded-[8px]'
        } ${className}`}
      >
        <Shield className="w-[46%] h-[46%]" />
      </span>
    );
  }

  return (
    <span
      style={{ width, height }}
      className={`relative inline-flex items-center justify-center align-middle leading-none shrink-0 overflow-hidden ${
        shape === 'circle' ? 'rounded-full' : 'rounded-[8px]'
      } ${className}`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`/flags/${normalized}.svg`}
        alt={alt}
        referrerPolicy="no-referrer"
        className="w-full h-full object-cover object-center block select-none"
        draggable={false}
      />
    </span>
  );
}
