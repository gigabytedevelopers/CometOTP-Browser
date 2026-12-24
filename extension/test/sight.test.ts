// When a click in the menu counts (src/fill/sight.ts). What the browser reports is tried in a real
// one (tools/load-test.ts).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { InViewSince, SEEN_MS, inView } from '../src/fill/sight.js';

describe('InViewSince', () => {
  it('counts a click once the menu has been in view for a moment', () => {
    const since = new InViewSince();
    assert.equal(since.sighting(0), 'early');
    since.saw(true, 100);
    since.saw(true, 300);
    assert.equal(since.sighting(100 + SEEN_MS - 1), 'early');
    assert.equal(since.sighting(100 + SEEN_MS), 'seen');
  });

  it('does not count one while the menu is hidden, and starts again when it returns', () => {
    const since = new InViewSince();
    since.saw(true, 0);
    since.saw(false, 1000);
    assert.equal(since.sighting(5000), 'hidden');
    since.saw(true, 6000);
    assert.equal(since.sighting(6000 + SEEN_MS - 1), 'early');
    assert.equal(since.sighting(6000 + SEEN_MS), 'seen');
  });
});

describe('inView', () => {
  const box = (width: number, height: number) => ({ width, height });
  const view = (isVisible: boolean | undefined, shown = box(280, 40)) => ({ isVisible, boundingClientRect: box(280, 40), intersectionRect: shown });

  it('takes the browser’s word, and nothing for a yes', () => {
    assert.ok(inView(view(true)));
    assert.ok(!inView(view(false)));
    assert.ok(!inView(view(undefined)));
  });

  it('lets a list that scrolls cut a row off, but not the page', () => {
    assert.ok(inView(view(true, box(280, 20))));
    assert.ok(!inView(view(true, box(280, 19))));
    assert.ok(!inView(view(true, box(200, 40))));
    assert.ok(!inView({ isVisible: true, boundingClientRect: box(0, 0), intersectionRect: box(0, 0) }));
  });
});
