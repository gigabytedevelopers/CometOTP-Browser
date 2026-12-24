// How the popup writes services and codes (src/popup/format.ts).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { siteHost } from '../src/fill/sites.js';
import { badgeColor, forSite, groupCode, iconPath, initials, matches, skewText, updatedText } from '../src/popup/format.js';

describe('popup formatting', () => {
  it('groups codes as CometOTP does, and leaves Steam codes whole', () => {
    assert.equal(groupCode('123456'), '123 456');
    assert.equal(groupCode('12345678'), '1234 5678');
    assert.equal(groupCode('1234567'), '123 4567');
    assert.equal(groupCode('1234'), '1234');
    assert.equal(groupCode('2B4FX', 'steam'), '2B4FX');
  });

  it('says how long ago the phone sent its copy', () => {
    const now = 1_791_763_200_000;
    const seconds = now / 1000;
    assert.equal(updatedText(seconds - 20, now), 'Updated just now');
    assert.equal(updatedText(seconds - 60, now), 'Updated 1 minute ago');
    assert.equal(updatedText(seconds - 5 * 60, now), 'Updated 5 minutes ago');
    assert.equal(updatedText(seconds - 2 * 3600, now), 'Updated 2 hours ago');
    assert.equal(updatedText(seconds - 3 * 86400, now), 'Updated 3 days ago');
    assert.equal(updatedText(seconds + 60, now), 'Updated just now');
  });

  it('makes the letter tile CometOTP does: the person’s initials, or the first letter or digit', () => {
    assert.equal(initials({ initials: 'Zq', issuer: 'GitHub', label: '' }), 'ZQ');
    assert.equal(initials({ issuer: 'Microsoft Azure', label: 'alice' }), 'M');
    assert.equal(initials({ issuer: '', label: 'bob@example.com' }), 'B');
    assert.equal(initials({ issuer: 'école', label: '' }), 'É');
    assert.equal(initials({ issuer: '1Password', label: '' }), '1');
    assert.equal(initials({ issuer: '*secret*', label: '' }), '?');
    assert.equal(initials({ issuer: '', label: '' }), '?');
  });

  it('keeps the person’s badge colour, and otherwise picks the one CometOTP does', () => {
    assert.equal(badgeColor({ badge: '#123456', issuer: 'x', label: '' }), '#123456');
    // In Java, "GitHub".hashCode() is 2133168099, "bob" 97717 and "Northwind" -1847194003.
    assert.equal(badgeColor({ issuer: 'GitHub', label: 'bob' }), '#e4c62e');
    assert.equal(badgeColor({ issuer: '', label: 'bob' }), '#59a2be');
    assert.equal(badgeColor({ issuer: 'Northwind', label: '' }), '#e4c62e');
    assert.equal(badgeColor({ issuer: '', label: '' }), '#f16364');
  });

  it('finds the icon the phone names, and takes nothing else for one', () => {
    assert.equal(iconPath('Github'), '../icons/services/Github.svg');
    assert.equal(iconPath(undefined), null);
    assert.equal(iconPath(''), null);
    assert.equal(iconPath('../ui/lock'), null);
    assert.equal(iconPath('https://example.com/x'), null);
  });

  it('searches the issuer, label and tags, ignoring case and accents', () => {
    const service = { issuer: 'Société Générale', label: 'alice@example.com', tags: ['Work'] };
    assert.ok(matches(service, 'societe'));
    assert.ok(matches(service, 'ALICE'));
    assert.ok(matches(service, 'work'));
    assert.ok(matches(service, '  '));
    assert.ok(!matches(service, 'github'));
  });

  it('says how far off the clock is', () => {
    assert.equal(skewText(45_000), '45 seconds');
    assert.equal(skewText(-90_000), '90 seconds');
    assert.equal(skewText(300_000), '5 minutes');
  });
});

describe('the services the popup lists first for the site in front', () => {
  const github = { id: 'gh', issuer: 'GitHub' };
  const google = { id: 'gg', issuer: 'Google' };
  const okta = { id: 'ok', issuer: 'Okta' };
  const all = [github, google, okta];

  it('lists every service among the rest, in the vault’s order, without a site', () => {
    assert.deepEqual(forSite(all, null, { ok: ['github.com'] }, {}), { linked: [], matching: [], others: all });
    // Pages that are not https have no site, as for filling.
    assert.deepEqual(forSite(all, siteHost('http://github.com/login'), {}, {}).others, all);
  });

  it('puts the services filled on the site first, then those named like it', () => {
    const groups = forSite(all, siteHost('https://www.github.com/sessions/two-factor'), { ok: ['github.com'] }, {});
    assert.deepEqual(groups, { linked: [okta], matching: [github], others: [google] });
  });

  it('offers a look-alike site a service by its name only, until the service is filled on its own site', () => {
    assert.deepEqual(forSite(all, 'github.top', {}, {}).matching, [github]);
    const linked = forSite(all, 'github.top', { gh: ['github.com'] }, {});
    assert.deepEqual([linked.linked, linked.matching], [[], []]);
    assert.deepEqual(forSite(all, 'github.com', { gh: ['github.com'] }, {}).linked, [github]);
  });

  it('leaves out a service the person took off the site', () => {
    const groups = forSite(all, 'github.com', {}, { gh: ['github.com'] });
    assert.deepEqual(groups, { linked: [], matching: [], others: all });
  });
});
