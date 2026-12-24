// Whether the person can really see the menu they click in. The menu sits in a page that decides
// what is drawn around it: the page can make it all but transparent, or cover it with something
// that lets clicks through, and so have the person choose a service without knowing. Chromium says
// whether something is in plain view, neither covered, faded nor distorted, whatever page it is in
// (IntersectionObserver's trackVisibility); the menu counts a click only when it has been so for a
// moment, and what was clicked still is just after. A choice made in a menu that was not in plain
// view is confirmed in a window of the extension's own (src/fill/confirm.ts), which no page can draw
// over. Firefox does not say, so there only a service's first fill on a site is confirmed that way.

/** How long the menu must have been in plain view before a click in it counts: enough to notice it. */
export const SEEN_MS = 500;

/** How long to wait for the browser to say whether what was clicked is in view. */
const ANSWER_MS = 1000;

/** What an observer that tracks visibility reports; the built-in types do not have it yet. */
export interface View {
  /** Whether it is in plain view: Chromium says so only when sure, and undefined means it cannot say. */
  isVisible?: boolean;
  boundingClientRect: { width: number; height: number };
  intersectionRect: { width: number; height: number };
}

/**
 * What a click is worth: "seen" counts; "early" came before the person could have noticed the menu,
 * and is ignored; "hidden" came while the page covers the menu or changes how it looks, which some
 * do for reasons of their own, so the person is asked outside the page.
 */
export type Sighting = 'seen' | 'early' | 'hidden';

/**
 * Whether what was clicked is in plain view: not covered, and shown in its whole width. A row at
 * the edge of a list that scrolls is cut off in height, so half of that will do.
 */
export function inView(view: View): boolean {
  const { boundingClientRect: whole, intersectionRect: shown } = view;
  return view.isVisible === true && whole.width > 0 && shown.width >= whole.width * 0.98 && shown.height >= whole.height * 0.5;
}

/** Since when something has been in plain view, from what an observer reports of it. */
export class InViewSince {
  /** Null while it is out of view, undefined before the first report. */
  private since: number | null | undefined;

  saw(visible: boolean, now: number): void {
    if (!visible) this.since = null;
    else this.since ??= now;
  }

  sighting(now: number): Sighting {
    if (this.since === undefined) return 'early';
    if (this.since === null) return 'hidden';
    return now - this.since < SEEN_MS ? 'early' : 'seen';
  }
}

/** Observes `target`'s visibility. The browser takes no less than 100 ms between reports. */
function observe(target: Element, report: (view: View) => void): IntersectionObserver {
  const options: IntersectionObserverInit & { trackVisibility: boolean; delay: number } = { trackVisibility: true, delay: 100 };
  const observer = new IntersectionObserver((views) => report(views[views.length - 1] as unknown as View), options);
  observer.observe(target);
  return observer;
}

/** Whether this browser says what is in plain view: Chromium does, Firefox does not. */
export function tellsVisibility(): boolean {
  return 'isVisible' in IntersectionObserverEntry.prototype;
}

/**
 * Watches `menu`, and gives a function that says what a click on something in it is worth. Every
 * click counts where the browser cannot tell.
 */
export function watch(menu: Element): (clicked: Element) => Promise<Sighting> {
  if (!tellsVisibility()) return () => Promise.resolve('seen');
  const since = new InViewSince();
  observe(menu, (view) => since.saw(view.isVisible === true, performance.now()));
  return async (clicked) => {
    const before = since.sighting(performance.now());
    if (before !== 'seen') return before;
    // Asked anew, so a page that hides the menu just before a click is caught as well.
    const now = await new Promise<boolean>((resolve) => {
      const answer = (visible: boolean) => {
        observer.disconnect();
        clearTimeout(timer);
        resolve(visible);
      };
      const timer = setTimeout(() => answer(false), ANSWER_MS);
      const observer = observe(clicked, (view) => answer(inView(view)));
    });
    return now ? since.sighting(performance.now()) : 'hidden';
  };
}
