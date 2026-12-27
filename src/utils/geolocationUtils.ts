/**
 * Geolocation & Qatar Site Geofencing Utility
 * Automatically resolves employee coordinates to Anupom Trading & Contracting Company operational sites
 */

export interface CompanySiteGeo {
  id: string;
  name: string;
  category: 'Head Office' | 'Site' | 'Workshop / Yard' | 'Camp';
  latitude: number;
  longitude: number;
  radiusMeters: number;
  zone: string;
}

export const QATAR_COMPANY_SITES: CompanySiteGeo[] = [
  {
    id: 'site-doha-hq',
    name: 'Doha Head Office (West Bay)',
    category: 'Head Office',
    latitude: 25.3216,
    longitude: 51.5312,
    radiusMeters: 800,
    zone: 'Al Dafna, West Bay, Doha'
  },
  {
    id: 'site-ras-laffan',
    name: 'Ras Laffan Industrial Site (North Field Ops)',
    category: 'Site',
    latitude: 25.9032,
    longitude: 51.5284,
    radiusMeters: 4000,
    zone: 'Ras Laffan Petrochemicals Industrial City'
  },
  {
    id: 'site-birkat-awamer',
    name: 'Birkat Al Awamer Logistics Yard & Workshop',
    category: 'Workshop / Yard',
    latitude: 25.1235,
    longitude: 51.4921,
    radiusMeters: 1200,
    zone: 'Birkat Al Awamer Logistics Zone'
  },
  {
    id: 'site-mesaieed',
    name: 'Mesaieed Operational Site (Industrial Project)',
    category: 'Site',
    latitude: 24.9924,
    longitude: 51.5518,
    radiusMeters: 3000,
    zone: 'Mesaieed Industrial City'
  },
  {
    id: 'site-shahaniya',
    name: 'Shahaniya Staff Accommodations & Camp',
    category: 'Camp',
    latitude: 25.3721,
    longitude: 51.2294,
    radiusMeters: 1000,
    zone: 'Al Shahaniya Camp 14'
  }
];

// Calculate distance between two lat/lng points using Haversine formula
export function getDistanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371e3; // Earth's radius in meters
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

// Identify which Qatar company site the employee is closest to
export function resolveQatarSite(latitude: number | null, longitude: number | null): {
  siteName: string;
  zone: string;
  isWithinGeofence: boolean;
  distanceMeters: number | null;
} {
  if (latitude === null || longitude === null) {
    return {
      siteName: 'Remote / Unverified Location',
      zone: 'Qatar (GPS Pending)',
      isWithinGeofence: false,
      distanceMeters: null
    };
  }

  let closestSite = QATAR_COMPANY_SITES[0];
  let minDistance = getDistanceMeters(latitude, longitude, closestSite.latitude, closestSite.longitude);

  for (let i = 1; i < QATAR_COMPANY_SITES.length; i++) {
    const site = QATAR_COMPANY_SITES[i];
    const dist = getDistanceMeters(latitude, longitude, site.latitude, site.longitude);
    if (dist < minDistance) {
      minDistance = dist;
      closestSite = site;
    }
  }

  const isWithin = minDistance <= closestSite.radiusMeters;

  if (isWithin) {
    return {
      siteName: closestSite.name,
      zone: closestSite.zone,
      isWithinGeofence: true,
      distanceMeters: minDistance
    };
  }

  // If outside site radius but inside Qatar bounding box
  const inQatar = latitude >= 24.4 && latitude <= 26.2 && longitude >= 50.7 && longitude <= 51.7;
  if (inQatar) {
    const distKm = (minDistance / 1000).toFixed(1);
    return {
      siteName: `Qatar Mobile Transit (${distKm} km from ${closestSite.name})`,
      zone: 'Doha & Regional Operations, Qatar',
      isWithinGeofence: false,
      distanceMeters: minDistance
    };
  }

  return {
    siteName: 'Offshore / Remote Network Device',
    zone: 'External Network Location',
    isWithinGeofence: false,
    distanceMeters: minDistance
  };
}

export interface GeolocationResult {
  latitude: number | null;
  longitude: number | null;
  accuracy: number | null;
  status: 'Captured' | 'Permission Denied' | 'Unavailable' | 'Simulated';
  siteName: string;
  addressDescription: string;
  deviceType: 'Mobile' | 'Desktop' | 'Tablet';
  mapUrl: string;
}

// Detect device type from userAgent
export function detectDeviceType(): 'Mobile' | 'Desktop' | 'Tablet' {
  if (typeof navigator === 'undefined') return 'Desktop';
  const ua = navigator.userAgent.toLowerCase();
  if (/(tablet|ipad|playbook|silk)|(android(?!.*mobi))/i.test(ua)) {
    return 'Tablet';
  }
  if (/Mobile|iP(hone|od)|Android|BlackBerry|IEMobile|Kindle|Silk-Accelerated|(hpw|web)OS|Opera M(obi|ini)/i.test(ua)) {
    return 'Mobile';
  }
  return 'Desktop';
}

/**
 * Capture browser GPS coordinates with a quick 4-second timeout.
 * Automatically falls back gracefully if permission is denied or running in sandboxed iframe.
 */
export async function captureBrowserLocation(fallbackSiteId = 'site-doha-hq'): Promise<GeolocationResult> {
  const deviceType = detectDeviceType();

  // If browser doesn't support geolocation
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    const fallbackSite = QATAR_COMPANY_SITES.find(s => s.id === fallbackSiteId) || QATAR_COMPANY_SITES[0];
    return {
      latitude: fallbackSite.latitude,
      longitude: fallbackSite.longitude,
      accuracy: 25,
      status: 'Unavailable',
      siteName: fallbackSite.name,
      addressDescription: `${fallbackSite.zone} (Default Corporate Network)`,
      deviceType,
      mapUrl: `https://www.google.com/maps?q=${fallbackSite.latitude},${fallbackSite.longitude}`
    };
  }

  try {
    const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(
        resolve,
        reject,
        {
          enableHighAccuracy: true,
          timeout: 4000,
          maximumAge: 60000
        }
      );
    });

    const lat = pos.coords.latitude;
    const lng = pos.coords.longitude;
    const acc = Math.round(pos.coords.accuracy || 15);
    const resolved = resolveQatarSite(lat, lng);

    return {
      latitude: lat,
      longitude: lng,
      accuracy: acc,
      status: 'Captured',
      siteName: resolved.siteName,
      addressDescription: resolved.zone,
      deviceType,
      mapUrl: `https://www.google.com/maps?q=${lat},${lng}`
    };
  } catch (err: any) {
    // If denied or timed out, use corporate site based on employee work location
    const fallbackSite = QATAR_COMPANY_SITES.find(s => s.id === fallbackSiteId) || QATAR_COMPANY_SITES[0];
    const isDenied = err?.code === 1; // GeolocationPositionError.PERMISSION_DENIED

    return {
      latitude: fallbackSite.latitude,
      longitude: fallbackSite.longitude,
      accuracy: 50,
      status: isDenied ? 'Permission Denied' : 'Simulated',
      siteName: `${fallbackSite.name} (${isDenied ? 'GPS Restricted' : 'Network IP Location'})`,
      addressDescription: `${fallbackSite.zone} • Qatar Corporate Gateway`,
      deviceType,
      mapUrl: `https://www.google.com/maps?q=${fallbackSite.latitude},${fallbackSite.longitude}`
    };
  }
}
