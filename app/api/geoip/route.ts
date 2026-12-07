import { NextRequest, NextResponse } from 'next/server';
import {
  COUNTRY_CENTROIDS,
  DEFAULT_ORIGIN_IP_LOCATION,
  type DetectedIpLocation,
} from '@/lib/world-map-math';

function isPrivateOrLocalIp(ip: string): boolean {
  const clean = ip.trim();
  if (!clean) return true;
  if (
    clean === '127.0.0.1' ||
    clean === '::1' ||
    clean === 'localhost' ||
    clean.startsWith('10.') ||
    clean.startsWith('192.168.') ||
    clean.startsWith('172.16.') ||
    clean.startsWith('172.17.') ||
    clean.startsWith('172.18.') ||
    clean.startsWith('172.19.') ||
    clean.startsWith('172.2') ||
    clean.startsWith('172.30.') ||
    clean.startsWith('172.31.') ||
    clean.startsWith('fc') ||
    clean.startsWith('fd') ||
    clean.startsWith('fe80:')
  ) {
    return true;
  }
  return false;
}

/**
 * Lightweight IP geolocation endpoint for the Home unprotected map.
 * Uses CDN/edge geo headers when available on deployed environments and cleanly
 * falls back to Iran (Tehran) when running locally or in preview sandboxes.
 */
export async function GET(request: NextRequest) {
  const forwardedFor = request.headers.get('x-forwarded-for') ?? '';
  const clientIp =
    forwardedFor.split(',')[0]?.trim() ||
    request.headers.get('x-real-ip')?.trim() ||
    '';

  const edgeCountry = (
    request.headers.get('cf-ipcountry') ||
    request.headers.get('x-vercel-ip-country') ||
    request.headers.get('x-appengine-country') ||
    ''
  )
    .trim()
    .toUpperCase();

  const edgeCity = (
    request.headers.get('x-vercel-ip-city') ||
    request.headers.get('x-appengine-city') ||
    ''
  ).trim();

  if (clientIp && !isPrivateOrLocalIp(clientIp) && edgeCountry && COUNTRY_CENTROIDS[edgeCountry]) {
    const centroid = COUNTRY_CENTROIDS[edgeCountry];
    const resolved: DetectedIpLocation = {
      ip: clientIp,
      countryCode: edgeCountry,
      countryFa: centroid.nameFa,
      countryEn: centroid.nameEn,
      cityFa: edgeCity || centroid.nameFa,
      cityEn: edgeCity || centroid.nameEn,
      lat: centroid.lat,
      lon: centroid.lon,
    };
    return NextResponse.json(resolved, {
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  return NextResponse.json(DEFAULT_ORIGIN_IP_LOCATION, {
    headers: { 'Cache-Control': 'no-store' },
  });
}
