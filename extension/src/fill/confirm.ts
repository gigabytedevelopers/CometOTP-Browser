// The window that asks before a code is filled where the choice made in the menu is not enough: a
// service's first fill on a site, or a menu the page may have hidden or covered (src/fill/menus.ts).
// It is a window of the extension's own, so the site can neither draw over it nor change how it
// looks. It names the service and the site; the background fills the code once the person confirms.
//
// A site can still time things: have the person click fast, or press Enter, just as the window
// opens. So Fill takes nothing until the window has been in front for a moment, and Cancel has the
// focus until the person moves it.
import { display, isFillQuestion, type FillAsked, type FillConfirm, type FillQuestion } from './messages.js';

/** How long the window must have been in front before Fill can be clicked: enough to notice it. */
const READY_MS = 1000;

function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Missing #${id}`);
  return found as T;
}

const panel = element('question');
const site = element('site');
const text = element('text');
const fill = element<HTMLButtonElement>('fill');
const cancel = element<HTMLButtonElement>('cancel');
const error = element('error');

const ask = location.hash.slice(1);

async function close(): Promise<void> {
  const { id } = await chrome.windows.getCurrent();
  if (id !== undefined) await chrome.windows.remove(id);
}

/** Why the person is asked. */
function reason({ host, service }: FillQuestion): string {
  const name = display(service);
  if (service.here) {
    return (
      `${name} was filled on ${host} before, but the page may have hidden or covered the CometOTP menu. ` +
      'Fill the code only if you chose this service yourself.'
    );
  }
  // The first fill on a site links the service to it, and a name that matches proves nothing:
  // anyone can register github.top. So the person checks the address before it is linked.
  if (service.elsewhere.length) {
    return (
      `${name} was filled on ${service.elsewhere.join(', ')} before, not on ${host}. ` +
      'A site can pose as another to get its code. Fill it here only if you trust this site.'
    );
  }
  return (
    `${name} has not been filled on any site yet. Check that ${host} is its real address: a site can ` +
    'pose as another to get its code. Once filled, it is offered there first.'
  );
}

function fail(message: string): void {
  panel.hidden = true;
  error.textContent = message;
}

/** Lets Fill be clicked once the window has been in front for READY_MS, counted again each time it returns. */
function armFill(): void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const wait = () => {
    clearTimeout(timer);
    fill.disabled = true;
    if (document.hasFocus()) timer = setTimeout(() => (fill.disabled = false), READY_MS);
  };
  window.addEventListener('focus', wait);
  window.addEventListener('blur', wait);
  wait();
}

async function start(): Promise<void> {
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') void close();
  });
  const asked: FillAsked = { type: 'fill-asked', ask };
  const question = ask ? await chrome.runtime.sendMessage(asked).catch(() => null) : null;
  if (!isFillQuestion(question)) {
    fail('This has expired. Click the CometOTP button in the field again.');
    return;
  }
  site.textContent = question.host;
  text.textContent = reason(question);
  fill.textContent = question.service.elsewhere.length ? 'Fill anyway' : `Fill on ${question.host}`;
  cancel.addEventListener('click', () => void close());
  fill.addEventListener('click', () => {
    const confirm: FillConfirm = { type: 'fill-confirm', ask };
    void chrome.runtime
      .sendMessage(confirm)
      .catch(() => false)
      .then((filled) => {
        if (filled === true) return close();
        return fail('The code could not be filled. Click the CometOTP button in the field again.');
      });
  });
  panel.hidden = false;
  cancel.focus();
  armFill();
}

void start();
