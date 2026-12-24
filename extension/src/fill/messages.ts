// Messages for filling, between the content script, the background, the menu page and the window that
// confirms a fill. Only the extension's own scripts can send them; each receiver also checks who
// sent one, from what the browser says about the sender.
import type { Service } from '@cometotp/protocol';

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** Content script → background: may this frame show the button? The answer is a boolean. */
export interface FillHere {
  type: 'fill-here';
}

/** Content script → background: open a menu for the focused field. The answer is FillOpened. */
export interface FillOpen {
  type: 'fill-open';
}

/** The menu's one-time name, or null when this frame may not be filled. */
export interface FillOpened {
  menu: string | null;
}

/** Menu page → background: which tab and frame it was opened for. The answer is a ClaimedMenu or null. */
export interface FillClaim {
  type: 'fill-claim';
  menu: string;
}

export interface ClaimedMenu {
  tabId: number;
  frameId: number;
  /** The page's host, without "www.". */
  host: string;
}

/** Menu page → background: what to list. The answer is a MenuList. */
export interface FillList {
  type: 'fill-list';
  menu: string;
}

/** A service as the menu shows it: names only, never a secret. */
export type MenuEntry = Pick<Service, 'id' | 'issuer' | 'label' | 'icon' | 'initials' | 'badge' | 'tags'> & {
  /** Whether it is linked to this site: filled here (or on a site this one is within) before. */
  here: boolean;
  /** The other sites it is linked to, when it is not linked to this one. */
  elsewhere: string[];
};

/** A service's name in a sentence. */
export function display({ issuer, label }: MenuEntry): string {
  return issuer && label ? `${issuer} (${label})` : issuer || label;
}

export interface MenuList {
  /** "ready", or why there is nothing to list. */
  state: 'ready' | 'locked' | 'unpaired' | 'empty';
  linked: MenuEntry[];
  matching: MenuEntry[];
  others: MenuEntry[];
}

/** Menu page → background: fill the code of this service. The answer is a FillChosen. */
export interface FillChoose {
  type: 'fill-choose';
  menu: string;
  service: string;
  /** Whether the menu was in plain view when the person chose, as far as the browser says (sight.ts). */
  seen: boolean;
}

/** What came of a choice: the code was filled, a window asks the person first, or neither. */
export type FillChosen = 'filled' | 'asked' | 'failed';

/** Confirmation window → background: what it asks about. The answer is a FillQuestion or null. */
export interface FillAsked {
  type: 'fill-asked';
  /** The window's one-time name. */
  ask: string;
}

export interface FillQuestion {
  /** The page's host, without "www.". */
  host: string;
  service: MenuEntry;
}

/** Confirmation window → background: the person confirmed the fill. The answer is a boolean. */
export interface FillConfirm {
  type: 'fill-confirm';
  ask: string;
}

/**
 * Menu page → background: stop offering this service on the menu's site, where the person says it
 * does not belong. The answer is a boolean.
 */
export interface FillForget {
  type: 'fill-forget';
  menu: string;
  service: string;
}

/** Menu page → background → content script: how tall the menu is. */
export interface FillSize {
  type: 'fill-size';
  menu: string;
  height: number;
}

/**
 * Background → content script: the code to fill into the field the menu was opened for. The answer
 * is true, or nothing once that menu has closed.
 */
export interface FillCode {
  type: 'fill-code';
  menu: string;
  code: string;
}

/** Menu page → background → content script: close the menu. */
export interface FillClose {
  type: 'fill-close';
  menu: string;
}

export function isFillHere(value: unknown): value is FillHere {
  return isObject(value) && value.type === 'fill-here';
}

export function isFillOpen(value: unknown): value is FillOpen {
  return isObject(value) && value.type === 'fill-open';
}

export function isFillOpened(value: unknown): value is FillOpened {
  return isObject(value) && (value.menu === null || typeof value.menu === 'string');
}

export function isFillClaim(value: unknown): value is FillClaim {
  return isObject(value) && value.type === 'fill-claim' && typeof value.menu === 'string';
}

export function isClaimedMenu(value: unknown): value is ClaimedMenu {
  return isObject(value) && Number.isInteger(value.tabId) && Number.isInteger(value.frameId) && typeof value.host === 'string';
}

export function isFillList(value: unknown): value is FillList {
  return isObject(value) && value.type === 'fill-list' && typeof value.menu === 'string';
}

export function isMenuList(value: unknown): value is MenuList {
  return isObject(value) && typeof value.state === 'string' && Array.isArray(value.linked) && Array.isArray(value.matching) && Array.isArray(value.others);
}

export function isFillChoose(value: unknown): value is FillChoose {
  return (
    isObject(value) &&
    value.type === 'fill-choose' &&
    typeof value.menu === 'string' &&
    typeof value.service === 'string' &&
    typeof value.seen === 'boolean'
  );
}

export function isFillAsked(value: unknown): value is FillAsked {
  return isObject(value) && value.type === 'fill-asked' && typeof value.ask === 'string';
}

export function isFillQuestion(value: unknown): value is FillQuestion {
  return isObject(value) && typeof value.host === 'string' && isObject(value.service);
}

export function isFillConfirm(value: unknown): value is FillConfirm {
  return isObject(value) && value.type === 'fill-confirm' && typeof value.ask === 'string';
}

export function isFillForget(value: unknown): value is FillForget {
  return isObject(value) && value.type === 'fill-forget' && typeof value.menu === 'string' && typeof value.service === 'string';
}

export function isFillSize(value: unknown): value is FillSize {
  return isObject(value) && value.type === 'fill-size' && typeof value.menu === 'string' && typeof value.height === 'number';
}

export function isFillCode(value: unknown): value is FillCode {
  return isObject(value) && value.type === 'fill-code' && typeof value.menu === 'string' && typeof value.code === 'string';
}

export function isFillClose(value: unknown): value is FillClose {
  return isObject(value) && value.type === 'fill-close' && typeof value.menu === 'string';
}
