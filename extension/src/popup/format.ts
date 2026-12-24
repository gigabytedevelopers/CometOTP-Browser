// How the popup writes services and codes, apart from the page.
import type { Service } from '@cometotp/protocol';

import { offer, type Links, type Offer } from '../fill/sites.js';

/** A code in two groups, as CometOTP shows it: "123 456", "1234 5678"; Steam's as it is. */
export function groupCode(code: string, type: Service['type'] = 'totp'): string {
  if (type === 'steam' || code.length < 6) return code;
  const half = Math.floor(code.length / 2);
  return `${code.slice(0, half)} ${code.slice(half)}`;
}

/** "Updated just now", "Updated 5 minutes ago", "Updated 3 days ago". */
export function updatedText(updatedSeconds: number, nowMs: number): string {
  const seconds = Math.max(0, Math.floor(nowMs / 1000) - updatedSeconds);
  const units: [number, string][] = [
    [86_400, 'day'],
    [3_600, 'hour'],
    [60, 'minute'],
  ];
  for (const [size, unit] of units) {
    const count = Math.floor(seconds / size);
    if (count >= 1) return `Updated ${count} ${unit}${count === 1 ? '' : 's'} ago`;
  }
  return 'Updated just now';
}

/**
 * What a service without an icon shows, as in CometOTP: the person's own initials, or the first
 * character of the issuer (or else the label), when it is a letter or a digit.
 */
export function initials(service: Pick<Service, 'initials' | 'issuer' | 'label'>): string {
  if (service.initials) return service.initials.toUpperCase();
  const first = [...(service.issuer || service.label).trim()][0] ?? '';
  return /[\p{L}\p{N}]/u.test(first) ? first.toUpperCase() : '?';
}

/** The colours CometOTP picks from for a service whose colour the person did not choose. */
const BADGES = ['#f16364', '#f58559', '#f9a43e', '#e4c62e', '#67bf74', '#59a2be', '#2093cd', '#ad62a7'];

/** The person's badge colour, or the one CometOTP picks for the same name (Java's String.hashCode). */
export function badgeColor(service: Pick<Service, 'badge' | 'issuer' | 'label'>): string {
  if (service.badge) return service.badge;
  const name = service.issuer || service.label;
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (Math.imul(hash, 31) + name.charCodeAt(i)) | 0;
  return BADGES[Math.abs(hash) % BADGES.length]!;
}

/** Where the icon the phone names is, from any of the pages, or null when it names none. */
export function iconPath(icon: string | undefined): string | null {
  return icon && /^\w+$/.test(icon) ? `../icons/services/${icon}.svg` : null;
}

/** Whether a search matches the issuer, label or a tag, ignoring case and accents. */
export function matches(service: Pick<Service, 'issuer' | 'label' | 'tags'>, query: string): boolean {
  const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const wanted = fold(query.trim());
  if (!wanted) return true;
  return [service.issuer, service.label, ...(service.tags ?? [])].some((text) => fold(text).includes(wanted));
}

/** How far the clock is off, in words: "45 seconds", "3 minutes". */
export function skewText(skewMs: number): string {
  const seconds = Math.round(Math.abs(skewMs) / 1000);
  if (seconds < 120) return `${seconds} seconds`;
  return `${Math.round(seconds / 60)} minutes`;
}

/**
 * What the popup lists for the site of the tab in front, as the fill menu does (src/fill/sites.ts,
 * offer): the services filled there, then those whose issuer names it, then the rest. Without a
 * site, such as a page that is not https, every service is among the rest.
 */
export function forSite<S extends { id: string; issuer: string }>(services: S[], host: string | null, links: Links, hidden: Links): Offer<S> {
  return host ? offer(services, links, host, hidden) : { linked: [], matching: [], others: [...services] };
}
