// The square before a service's name, as in CometOTP: the service's icon, which the phone names and
// the extension carries (static/icons/services/), or a letter on a colour when it has none.
import type { Service } from '@cometotp/protocol';

import { badgeColor, iconPath, initials } from '../popup/format.js';

export function tile(service: Pick<Service, 'icon' | 'initials' | 'badge' | 'issuer' | 'label'>): HTMLSpanElement {
  const square = document.createElement('span');
  square.className = 'tile';
  square.setAttribute('aria-hidden', 'true');
  const letters = () => {
    square.textContent = initials(service);
    square.style.background = badgeColor(service);
  };
  const path = iconPath(service.icon);
  if (!path) {
    letters();
    return square;
  }
  const image = document.createElement('img');
  image.alt = '';
  // An icon newer than this extension: the phone's app has it, the extension does not yet.
  image.addEventListener('error', letters);
  image.src = path;
  square.append(image);
  return square;
}
