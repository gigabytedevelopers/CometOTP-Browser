// The extension's background: a service worker in Chromium and a background script in Firefox,
// both loaded as a module. It locks the extension after a time without input (15 minutes unless
// chosen in its settings) and, unless that is turned off, when the computer locks (Firefox does
// not report that, so there the time without input applies). Quitting the browser locks it too,
// as storage.session is cleared. It keeps the vault current, downloading
// at start-up and every 15 minutes (protocol §7.2). Once the person allows access to sites, it
// runs the content script that puts a CometOTP button in code fields, and serves its menus. It also
// answers the popup's ping with its version, which shows that the two can talk
// (tools/load-test.ts relies on it). If the person turned usage statistics on, it sends them,
// for its pages and for the codes it fills.
import { updateContentScript } from './fill/access.js';
import {
  chooseService,
  claimMenu,
  confirmFill,
  forgetService,
  listMenu,
  mayFill,
  openMenu,
  passOn,
  question,
  windowClosed,
} from './fill/menus.js';
import {
  isFillAsked,
  isFillChoose,
  isFillClaim,
  isFillClose,
  isFillConfirm,
  isFillForget,
  isFillHere,
  isFillList,
  isFillOpen,
  isFillSize,
} from './fill/messages.js';
import { lock } from './lock/lock.js';
import { isPing, isUsage, type Pong } from './messages.js';
import { idleAction } from './settings/choices.js';
import { autoLockMinutes, lockWithComputer } from './settings/prefs.js';
import { sync } from './sync/sync.js';
import { sendUsage } from './usage/usage.js';

/** Whether a message comes from one of the extension's own pages, not a content script in a site. */
function fromExtension(sender: chrome.runtime.MessageSender): boolean {
  return sender.id === chrome.runtime.id && (sender.url?.startsWith(chrome.runtime.getURL('')) ?? false);
}

// The time without input before locking is a setting (15 minutes unless chosen), set again each
// time the background starts; the settings page sets it at once when it changes.
void autoLockMinutes().then((minutes) => chrome.idle.setDetectionInterval(minutes * 60));
chrome.idle.onStateChanged.addListener((state) => void onIdleState(state));

/** While the computer is locked and that does not lock the extension: the chosen time, counted again. */
const IDLE_ALARM = 'lock-after-idle';

async function onIdleState(state: chrome.idle.IdleState): Promise<void> {
  const action = idleAction(state, await lockWithComputer());
  if (action === 'lock') await lock('computer');
  else if (action === 'stop') await chrome.alarms.clear(IDLE_ALARM);
  else if (action === 'start') await chrome.alarms.create(IDLE_ALARM, { delayInMinutes: await autoLockMinutes() });
  else await lockIfIdle();
}

/**
 * Locks if there has been no input for the chosen time. The browser says "idle" by the time it was
 * given, which goes back to its default of a minute whenever the extension reloads, as on an
 * update, until the background sets it again; so the time is checked here before locking.
 */
async function lockIfIdle(): Promise<void> {
  const minutes = await autoLockMinutes();
  chrome.idle.setDetectionInterval(minutes * 60);
  if ((await chrome.idle.queryState(minutes * 60)) !== 'active') await lock('idle', minutes);
}

/** Minutes between downloads; the popup downloads whenever it opens too. */
const SYNC_MINUTES = 15;

// The alarm outlives the background being stopped; it is made once, so its schedule is kept.
void chrome.alarms.get('sync').then((alarm) => {
  if (!alarm) void chrome.alarms.create('sync', { periodInMinutes: SYNC_MINUTES, delayInMinutes: 1 });
});
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'sync') void sync();
  // The chosen time has passed since the computer locked, with nobody back since.
  else if (alarm.name === IDLE_ALARM) {
    void chrome.idle.queryState(15).then(async (state) => {
      if (state !== 'active') await lock('idle', await autoLockMinutes());
    });
  }
});
chrome.runtime.onStartup.addListener(() => {
  void sync();
  void updateContentScript();
});

// The content script runs exactly while access to sites is granted, however it was granted or
// taken back: from the popup, or in the browser's settings for the extension.
chrome.runtime.onInstalled.addListener(() => void updateContentScript());
chrome.permissions.onAdded.addListener(() => void updateContentScript(true));
chrome.permissions.onRemoved.addListener(() => void updateContentScript());

chrome.windows.onRemoved.addListener((windowId) => void windowClosed(windowId));

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (isPing(message)) {
    const pong: Pong = { type: 'pong', version: chrome.runtime.getManifest().version };
    sendResponse(pong);
  } else if (isFillHere(message)) {
    sendResponse(mayFill(sender));
  } else if (isFillOpen(message)) {
    void openMenu(sender).then(sendResponse);
    return true;
  } else if (isFillClaim(message)) {
    void claimMenu(message.menu, sender).then(sendResponse);
    return true;
  } else if (isFillList(message)) {
    void listMenu(message.menu, sender).then(sendResponse);
    return true;
  } else if (isFillChoose(message)) {
    void chooseService(message.menu, message.service, message.seen, sender).then(
      (chosen) => {
        sendResponse(chosen);
        if (chosen === 'filled') void sendUsage('code_filled');
      },
      () => sendResponse('failed'),
    );
    return true;
  } else if (isFillAsked(message)) {
    void question(message.ask, sender).then(sendResponse, () => sendResponse(null));
    return true;
  } else if (isFillConfirm(message)) {
    void confirmFill(message.ask, sender).then(
      (filled) => {
        sendResponse(filled);
        if (filled) void sendUsage('code_filled');
      },
      () => sendResponse(false),
    );
    return true;
  } else if (isFillForget(message)) {
    void forgetService(message.menu, message.service, sender).then(sendResponse, () => sendResponse(false));
    return true;
  } else if (isFillSize(message) || isFillClose(message)) {
    void passOn(message, sender);
  } else if (isUsage(message) && fromExtension(sender)) {
    void sendUsage(message.event);
  }
  return undefined;
});
