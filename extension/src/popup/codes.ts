// The codes, in the popup: one card per service, in the phone's order, with its current code,
// recomputed as each period turns. As in CometOTP, the ring in the top bar counts down the 30
// seconds most codes last, a code with another period has a ring of its own, and both turn red
// just before the codes change. Clicking a card copies its code. Cards are built with DOM calls,
// never from HTML, as names come from the vault.
//
// The services for the site of the tab in front come first, as in the fill menu: those filled on
// it, then those whose issuer names it. A name proves nothing about a site, as "GitHub" names
// github.top as well as github.com, so those say they were matched by name and to check the
// address. The browser shows the popup the tab's address for the click that opened it
// (activeTab), or with access to sites once filling is on; it stays here and is not kept.
import { generateCode, secondsLeft, type Service } from '@cometotp/protocol';

import { readHidden, readLinks } from '../fill/links.js';
import { siteHost, type Links } from '../fill/sites.js';
import { localKey } from '../lock/lock.js';
import { MAX_SKEW_MS, services, syncStatus, type SyncWarning } from '../sync/sync.js';
import { report } from '../usage/usage.js';
import { ring, type Ring } from '../ui/ring.js';
import { tile } from '../ui/tile.js';
import { forSite, groupCode, matches, skewText, updatedText } from './format.js';

function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Missing #${id}`);
  return found as T;
}

const list = element<HTMLUListElement>('services');
const siteTitle = element('site-title');
const siteLinked = element<HTMLUListElement>('site-linked');
const siteNote = element('site-note');
const siteNamed = element<HTMLUListElement>('site-named');
const othersTitle = element('others-title');
const logo = element('logo');
const searchBar = element('search-bar');
const search = element<HTMLInputElement>('search');
const searchOpen = element<HTMLButtonElement>('search-open');
const empty = element('codes-empty');
const emptyPicture = element('empty-picture');
const emptyTitle = element('empty-title');
const emptyText = element('empty-text');
const updated = element('updated');
const clockWarning = element('clock-warning');
const syncWarning = element('sync-warning');
const repair = element('repair');
const copied = element('copied');

const WARNINGS: Record<SyncWarning, string> = {
  rollback: 'The relay sent an older copy than this browser has, so it was ignored. If this keeps happening, the relay may be holding back updates.',
  'bad-vault': 'The relay sent a copy that does not open, so it was ignored. These are the codes from before.',
  'needs-update': 'Your phone sent its services in a newer format. Update the CometOTP extension to see them.',
  repair: 'The relay no longer knows this browser. Remove it in CometOTP on your phone, then disconnect it here and pair it again.',
  unreachable: 'The relay could not be reached. These codes are from the last copy downloaded.',
};

/** The period of the ring in the top bar, and how many seconds before its end a code turns red. */
const SHARED_PERIOD = 30;
const ENDING = 8;
const sharedRing = ring(32, 2.5);
element('countdown').append(sharedRing.element);
sharedRing.element.hidden = true;

/** A row and the code it shows, for the period it was computed for. */
interface Row {
  service: Service;
  item: HTMLLIElement;
  button: HTMLButtonElement;
  code: HTMLElement;
  copyIcon: HTMLElement;
  /** Its own countdown, when its period is not the one the top bar counts. */
  ring: Ring | null;
  counter: number | null;
  value: string;
}

let rows: Row[] = [];
/** The services the rows were built from, and the site's, to rebuild them only when something changed. */
let shownFrom = '';
let timer: ReturnType<typeof setInterval> | undefined;

/** The site of the tab in front, or null: a page that is not https, or no access to its address. */
const siteHere: Promise<string | null> = chrome.tabs.query({ active: true, currentWindow: true }).then(
  ([tab]) => siteHost(tab?.url),
  () => null,
);

/** The site of the tab in front, and the ids of its services: filled there, and named like it. */
interface Site {
  host: string | null;
  linked: string[];
  matching: string[];
}

async function siteServices(all: Service[]): Promise<Site> {
  const host = await siteHere;
  const key = host && all.length ? await localKey() : null;
  const none = (): [Links, Links] => [{}, {}];
  const [links, hidden] = key ? await Promise.all([readLinks(key), readHidden(key)]).catch(none) : none();
  const { linked, matching } = forSite(all, host, links, hidden);
  return { host, linked: linked.map((s) => s.id), matching: matching.map((s) => s.id) };
}

/** Puts each row in its list: the site's services filled there, those named like it, and the rest. */
function place(site: Site): void {
  const linked = new Set(site.linked);
  const named = new Set(site.matching);
  const items = (keep: (id: string) => boolean) => rows.filter((r) => keep(r.service.id)).map((r) => r.item);
  siteLinked.replaceChildren(...items((id) => linked.has(id)));
  siteNamed.replaceChildren(...items((id) => named.has(id)));
  list.replaceChildren(...items((id) => !linked.has(id) && !named.has(id)));
  siteTitle.textContent = site.host ? `On ${site.host}` : '';
  siteNote.textContent = site.host
    ? `Matched by name. Check that ${site.host} is the service's real address before you use its code: a site can pose as another to get it.`
    : '';
}

function row(service: Service): Row {
  const item = document.createElement('li');
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'service';
  const names = document.createElement('span');
  names.className = 'names';
  const issuer = document.createElement('span');
  issuer.className = 'issuer';
  issuer.textContent = service.issuer || service.label;
  const code = document.createElement('span');
  code.className = 'code';
  names.append(issuer, code);
  if (service.issuer && service.label) {
    const label = document.createElement('span');
    label.className = 'label';
    label.textContent = service.label;
    names.append(label);
  }
  const trailing = document.createElement('span');
  trailing.className = 'trailing';
  trailing.setAttribute('aria-hidden', 'true');
  const own = service.period === SHARED_PERIOD ? null : ring(28, 2.5);
  if (own) trailing.append(own.element);
  const copyIcon = document.createElement('span');
  copyIcon.className = 'icon icon-copy';
  trailing.append(copyIcon);
  button.append(tile(service), names, trailing);
  item.append(button);
  const entry: Row = { service, item, button, code, copyIcon, ring: own, counter: null, value: '' };
  button.addEventListener('click', () => void copy(entry));
  return entry;
}

let toastTimer: ReturnType<typeof setTimeout> | undefined;

async function copy(entry: Row): Promise<void> {
  if (!entry.value) return;
  await navigator.clipboard.writeText(entry.value);
  report('code_copied');
  entry.button.classList.add('copied');
  entry.copyIcon.className = 'icon icon-check';
  copied.textContent = 'Copied to clipboard';
  copied.classList.add('shown');
  setTimeout(() => {
    entry.button.classList.remove('copied');
    entry.copyIcon.className = 'icon icon-copy';
  }, 1600);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => copied.classList.remove('shown'), 1600);
}

/** Recomputes codes whose period has turned, and moves every countdown. */
async function tick(): Promise<void> {
  const now = Date.now() / 1000;
  const shared = secondsLeft(SHARED_PERIOD, now);
  sharedRing.element.hidden = !rows.some((entry) => !entry.ring);
  sharedRing.element.classList.toggle('ending', shared <= ENDING);
  sharedRing.show(shared, SHARED_PERIOD, now);
  await Promise.all(
    rows.map(async (entry) => {
      const { service } = entry;
      const counter = Math.floor(now / service.period);
      if (counter !== entry.counter) {
        entry.counter = counter;
        entry.value = await generateCode(service, now);
        entry.code.textContent = groupCode(entry.value, service.type);
        entry.button.setAttribute('aria-label', `${service.issuer || service.label}${service.issuer && service.label ? ` (${service.label})` : ''}: ${entry.value.split('').join(' ')}. Copy`);
      }
      const left = secondsLeft(service.period, now);
      entry.ring?.show(left, service.period, now);
      entry.button.classList.toggle('ending', left <= ENDING);
    }),
  );
}

/** Whether some row of `items` is not hidden by the search. */
function showsAny(items: HTMLUListElement): boolean {
  return [...items.children].some((item) => !(item as HTMLElement).hidden);
}

function filter(): void {
  let shown = 0;
  for (const entry of rows) {
    entry.item.hidden = !matches(entry.service, search.value);
    if (!entry.item.hidden) shown++;
  }
  const named = showsAny(siteNamed);
  siteTitle.hidden = !(showsAny(siteLinked) || named);
  siteNote.hidden = !named;
  othersTitle.hidden = siteTitle.hidden || !showsAny(list);
  list.setAttribute('aria-label', siteTitle.hidden ? 'Your services' : 'Other services');
  empty.hidden = !(rows.length && !shown);
  if (!empty.hidden) showEmpty('no-results', 'No services found', 'Try searching again.');
}

/** What the page says in place of cards, under one of the app's pictures. */
function showEmpty(picture: 'empty' | 'no-results', title: string, text: string): void {
  empty.hidden = false;
  emptyPicture.className = `icon icon-${picture}`;
  emptyTitle.textContent = title;
  emptyText.textContent = text;
}

// The search takes the logo's place, from its button in the bottom bar or by typing.
function openSearch(): void {
  logo.hidden = true;
  searchBar.hidden = false;
  search.focus();
}

/** Closes the search and shows every service again. */
function closeSearch(): void {
  searchBar.hidden = true;
  logo.hidden = false;
  if (!search.value) return;
  search.value = '';
  filter();
}

searchOpen.addEventListener('click', openSearch);
element('search-close').addEventListener('click', () => {
  closeSearch();
  searchOpen.focus();
});
search.addEventListener('input', filter);
document.addEventListener('keydown', (event) => {
  if (!rows.length) return;
  if (event.key === 'Escape' && !searchBar.hidden) {
    // Otherwise the browser closes the popup.
    event.preventDefault();
    closeSearch();
    searchOpen.focus();
  } else if (searchBar.hidden && event.key.length === 1 && event.key !== ' ' && !event.ctrlKey && !event.metaKey && !event.altKey) {
    openSearch();
  }
});

/** Forgets the rows and stops the countdown, once the pairing is gone. */
export function clearCodes(): void {
  clearInterval(timer);
  rows = [];
  shownFrom = '';
  list.replaceChildren();
  siteLinked.replaceChildren();
  siteNamed.replaceChildren();
  siteTitle.hidden = siteNote.hidden = othersTitle.hidden = true;
  sharedRing.element.hidden = true;
  clearTimeout(toastTimer);
  copied.classList.remove('shown');
  closeSearch();
  delete document.body.dataset.codes;
}

/** Shows the copy's services and the sync status; call again after a sync. */
export async function renderCodes(): Promise<void> {
  const data = await services();
  const status = await syncStatus();
  const site = await siteServices(data?.payload.services ?? []);
  const from = JSON.stringify([data?.payload.services ?? null, site]);
  if (from !== shownFrom) {
    shownFrom = from;
    rows = (data?.payload.services ?? []).map(row);
    place(site);
  }
  if (!data) {
    showEmpty('empty', "Waiting for your phone's services…", 'They appear here once CometOTP on your phone sends them.');
    updated.textContent = '';
  } else {
    const skipped = data.skipped ? ` · ${data.skipped} could not be shown` : '';
    updated.textContent = `${updatedText(data.payload.updated, Date.now())} from ${data.payload.phone}${skipped}`;
    filter();
    if (!data.payload.services.length) showEmpty('empty', 'No services yet', 'In CometOTP on your phone, turn on Browser extension for the services you want here.');
  }

  const skew = status.skew;
  clockWarning.hidden = skew === null || Math.abs(skew) <= MAX_SKEW_MS;
  if (!clockWarning.hidden) {
    clockWarning.textContent = `This computer's clock is ${skewText(skew!)} off, so its codes may not work. Set the time automatically in its settings.`;
  }
  const stale = status.warning === 'unreachable' && (status.checkedAt === null || Date.now() - status.checkedAt > 30 * 60_000);
  const warning = status.warning === 'unreachable' ? (stale ? 'unreachable' : null) : status.warning;
  syncWarning.hidden = !warning;
  syncWarning.textContent = warning ? WARNINGS[warning] : '';
  repair.hidden = warning !== 'repair';

  clearInterval(timer);
  await tick();
  timer = setInterval(() => void tick(), 1000);
  document.body.dataset.codes = String(rows.length);
}
