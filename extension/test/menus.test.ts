// When the background fills the service chosen in a menu, and when it asks in a window first
// (src/fill/menus.ts), over the stand-in storage (./fake-browser.ts) and stand-ins for the tab the
// menu is in and for the browser's windows.
import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

import { buildPayload, randomBytes, sealVault, toBase64Url, type Bytes } from '@cometotp/protocol';

import { addLink, readLinks } from '../src/fill/links.js';
import { chooseService, claimMenu, confirmFill, openMenu, question, windowClosed } from '../src/fill/menus.js';
import { clearSessionKey, setSessionKey } from '../src/lock/storage.js';
import { acceptVault, storePairing } from '../src/sync/store.js';
import { installBrowser } from './fake-browser.js';

const SERVICE = 'AAAAAAAAAAAAAAAA';
const ORIGIN = 'chrome-extension://cometotp/';
const TAB = { id: 7, url: 'https://github.com/login' };

const field = { id: 'cometotp', url: TAB.url, tab: TAB, frameId: 0 };
const menuPage = (name: string) => ({ id: 'cometotp', url: `${ORIGIN}fill/menu.html#${name}`, tab: TAB, frameId: 3 });
const confirmPage = (ask: string) => ({ id: 'cometotp', url: `${ORIGIN}fill/confirm.html#${ask}` });

let localKey: Bytes;
/** What the field's frame was sent. */
let sent: { type: string; menu: string; code?: string }[];
/** Whether the field still has its menu open, and so takes a code. */
let waiting: boolean;
/** The windows open, by id, with the one-time name each was opened with. */
let windows: Map<number, string>;

const codes = () => sent.filter((message) => message.type === 'fill-code');
const links = async () => (await readLinks(localKey))[SERVICE] ?? [];

/** Opens a menu for the field and claims it, as the content script and the menu page do. */
async function menu(): Promise<string> {
  const { menu: name } = await openMenu(field);
  assert.ok(name);
  assert.ok(await claimMenu(name, menuPage(name)));
  return name;
}

/** The one-time name of the only window open. */
function asking(): string {
  assert.equal(windows.size, 1);
  return [...windows.values()][0]!;
}

beforeEach(async () => {
  installBrowser();
  sent = [];
  waiting = true;
  windows = new Map();
  let nextWindow = 1;
  Object.assign(chrome, {
    runtime: { id: 'cometotp', getURL: (path: string) => ORIGIN + path },
    tabs: {
      sendMessage: async (tabId: number, message: (typeof sent)[number]) => {
        assert.equal(tabId, TAB.id);
        sent.push(message);
        return message.type === 'fill-code' && waiting ? true : undefined;
      },
    },
    windows: {
      create: async ({ url }: { url: string }) => {
        const id = nextWindow++;
        windows.set(id, url.split('#')[1]!);
        return { id };
      },
      remove: async (id: number) => {
        windows.delete(id);
        await windowClosed(id);
      },
    },
  });
  localKey = randomBytes(32);
  const vaultId = randomBytes(16);
  const vaultKey = randomBytes(32);
  const id = toBase64Url(vaultId);
  await setSessionKey(toBase64Url(localKey));
  await storePairing({ relay: 'https://relay.example.com', vault: { id, read: toBase64Url(randomBytes(32)), key: toBase64Url(vaultKey) }, phone: 'Pixel 7' }, localKey);
  const payload = buildPayload({
    v: 1,
    phone: 'Pixel 7',
    updated: 1_791_763_200,
    services: [{ id: SERVICE, type: 'totp', secret: 'JBSWY3DPEHPK3PXP', algorithm: 'SHA1', digits: 6, period: 30, issuer: 'GitHub', label: 'alice' }],
  });
  await acceptVault(id, 1, await sealVault(vaultKey, vaultId, 1, payload));
});

describe('choosing a service', () => {
  it('fills at once where it was filled before, from a menu in plain view', async () => {
    await addLink(localKey, SERVICE, 'github.com');
    const name = await menu();
    assert.equal(await chooseService(name, SERVICE, true, menuPage(name)), 'filled');
    assert.match(codes()[0]!.code!, /^\d{6}$/);
    assert.equal(windows.size, 0);
  });

  it('asks in a window on its first fill, even with a name that matches, and links it once filled', async () => {
    const name = await menu();
    assert.equal(await chooseService(name, SERVICE, true, menuPage(name)), 'asked');
    assert.deepEqual(codes(), []);
    const ask = asking();
    const about = await question(ask, confirmPage(ask));
    assert.equal(about?.host, 'github.com');
    assert.equal(about?.service.here, false);
    assert.deepEqual(await links(), []);
    assert.equal(await confirmFill(ask, confirmPage(ask)), true);
    assert.equal(codes().length, 1);
    assert.deepEqual(await links(), ['github.com']);
    // The window asked once: its name fills nothing more.
    assert.equal(await confirmFill(ask, confirmPage(ask)), false);
    assert.equal(codes().length, 1);
  });

  it('asks in a window when the menu was not in plain view, wherever it was filled before', async () => {
    await addLink(localKey, SERVICE, 'github.com');
    const name = await menu();
    assert.equal(await chooseService(name, SERVICE, false, menuPage(name)), 'asked');
    assert.deepEqual(codes(), []);
    const ask = asking();
    assert.equal((await question(ask, confirmPage(ask)))?.service.here, true);
  });
});

describe('the window that asks', () => {
  it('is answered only by the extension’s own confirmation page, while unlocked', async () => {
    const name = await menu();
    await chooseService(name, SERVICE, true, menuPage(name));
    const ask = asking();
    for (const sender of [field, menuPage(ask), { ...confirmPage(ask), id: 'other' }, { id: 'cometotp' }]) {
      assert.equal(await question(ask, sender), null);
      assert.equal(await confirmFill(ask, sender), false);
    }
    assert.equal(await confirmFill('another', confirmPage('another')), false);
    await clearSessionKey();
    assert.equal(await question(ask, confirmPage(ask)), null);
    assert.equal(await confirmFill(ask, confirmPage(ask)), false);
    assert.deepEqual(codes(), []);
  });

  it('closes the menu when it is closed, and fills nothing after', async () => {
    const name = await menu();
    await chooseService(name, SERVICE, true, menuPage(name));
    const ask = asking();
    await chrome.windows.remove([...windows.keys()][0]!);
    assert.deepEqual(sent, [{ type: 'fill-close', menu: name }]);
    assert.equal(await confirmFill(ask, confirmPage(ask)), false);
    assert.deepEqual(codes(), []);
  });

  it('links nothing when the field is gone', async () => {
    const name = await menu();
    await chooseService(name, SERVICE, true, menuPage(name));
    const ask = asking();
    waiting = false;
    assert.equal(await confirmFill(ask, confirmPage(ask)), false);
    assert.deepEqual(await links(), []);
  });

  it('is the only one: asking again closes the one before', async () => {
    const first = await menu();
    await chooseService(first, SERVICE, true, menuPage(first));
    const old = asking();
    const second = await menu();
    await chooseService(second, SERVICE, true, menuPage(second));
    assert.notEqual(asking(), old);
    assert.deepEqual(sent, [{ type: 'fill-close', menu: first }]);
    assert.equal(await confirmFill(old, confirmPage(old)), false);
    assert.equal(await confirmFill(asking(), confirmPage(asking())), true);
  });
});
