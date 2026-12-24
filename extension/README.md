# CometOTP browser extension

One TypeScript source, built as a Manifest V3 extension for Chromium (Chrome, Edge, Brave, Opera,
Vivaldi) and for Firefox. It has its own lock (a password set on first use, and optionally a
passkey), pairs with CometOTP on a phone, and keeps an encrypted, read-only copy of the services
the phone shares. It shows their codes in its popup and, once turned on, fills them into sign-in
pages. Its settings page holds the rest, Disconnect included ([design](../docs/design.md), §10).

## The codes

Once paired and unlocked, the popup lists the copy's services in the phone's order
(`src/popup/codes.ts`) as CometOTP does, each on a card: its icon, issuer and label, and its
current code grouped as CometOTP groups it. A ring at the top counts down the 30 seconds most codes
last; a code with another period has its own on its card. Codes and rings turn red for the last
eight seconds. Codes are computed in the browser by the protocol package (§5: TOTP and Steam), and
each is recomputed as its period turns. Clicking a card copies its code. A search, opened from the
bottom bar or by typing, filters by issuer, label or tag, ignoring case and accents. Below the list
it says how long ago the phone sent the copy, and from which phone. Cards are built with DOM calls,
never from HTML, as every name comes from the vault.

Codes are only as good as the clock: each answer from the relay carries its time, and when this
computer's clock is more than 30 seconds off, the popup says so and how to fix it.

## How it looks

The extension's pages look like CometOTP on the phone, in light and dark. What they share is in
`static/ui/ui.css`: the app's colours, shapes, buttons, fields and switches, and its horizontal logo
at the top of every page. Each page's own stylesheet holds only its layout.

- **Service icons** are the app's (`static/icons/services/`), each under the name the phone sends
  ([protocol](../docs/protocol.md), §4.3). A service without one, or with one newer than the
  extension, gets the letter tile the app would draw: the person's initials or the first letter, on
  their colour or the one the app picks for that name.
- **The logo and icons** are not edited by hand: `tools/app_icons.py` converts them from a checkout
  of the Android app. Run it again when the app gains or changes icons:

  ```bash
  python3 -I extension/tools/app_icons.py ../CometOTP
  ```

- **The font** is Inter 4.001, regular and bold, the app's own files, under the SIL Open Font License
  (`static/fonts/`).
- **The toolbar button** keeps the mark alone, as browsers draw it square and as small as 16 pixels.

## Filling codes into sites

**Fill codes into sites** on the settings page turns on a CometOTP button in one-time-code
fields. Turning it on asks the browser for access to sites, which it words as reading and changing
all your data on all websites; nothing is asked at install, and **Turn off** (or the browser's own
settings for the extension) takes it back. Only https sites are covered, and http on this computer
for testing.

- **Which fields** (`src/fill/detect.ts`): those marked `autocomplete="one-time-code"`, and those
  whose name, label or placeholder says so ("otp", "MFA code", "Authentication code"…), or say
  "code" and take digits. Codes sent by text or email, recovery codes, coupons, postal codes and
  card codes are left alone, as are fields that say they are something else. A row of five to eight
  one-character boxes counts too, unless one of them says it is something else (the boxes of a
  date of birth, say), and gets one character per box.
- **The button** appears at the end of such a field while it is focused (`src/fill/field.ts`). It
  and the menu sit in a closed shadow root, styled through the CSS object model, so page styles
  and strict content security policies leave them alone. Only a person's click opens the menu.
- **The menu** is an extension page in a frame (`src/fill/menu.ts`), so the page sees neither the
  services nor any secret: only the code, once chosen, in the field the menu was opened for. It
  offers the services filled on this site before, then those whose issuer is the site's own name
  ("GitHub" on github.com, not on github.evil.com), and lists every other service below them, which
  the search narrows. It holds names only: the background computes the code of the service chosen,
  links the service to the site (sealed under the local key with the rest of the pairing) and sends
  the code to the field's frame. So the frame never holds the local key, and needs no storage of its
  own, which Firefox partitions for frames in other sites' pages.
- **The confirmation** opens in a small window of the extension's own (`src/fill/confirm.ts`), not in
  the menu. The menu is drawn in the page, which could make it all but transparent, or cover it
  with something that lets clicks through, and have the person choose and confirm without knowing;
  no page can draw over another window. The window names the service and the site. Its **Fill**
  takes no click until the window has been in front for a second, and **Cancel** has the focus, so
  fast clicks or an Enter meant for the page fill nothing. The background decides when to ask, and
  fills nothing until that window's page answers. Closing the window closes the menu.
- **A hidden or covered menu** gets no code on a site filled before either, in Chromium. There the
  menu learns from the browser whether it is in plain view (`src/fill/sight.ts`, an
  IntersectionObserver with `trackVisibility`). A click in the first half second is ignored, and one
  in a menu that is covered, faded or distorted opens the confirmation instead, so a page that
  restyles everything for good reasons costs one more click. Firefox cannot tell, so there a
  service linked to the site is filled at once.
- **A service linked to other sites** is never offered elsewhere. Chosen from the rest, it is filled
  only once the person confirms, as a site can pose as another to get its code.
- **A service offered where it does not belong**, filled there by mistake or matched by a name it
  shares with the site, is taken off the site with the **×** at the end of its row. Its link to the
  site goes, and if its issuer would still offer it there, the site is kept, sealed like the links,
  as one it is hidden on. It stays among the rest, and filling it there again links it once more.
  The settings page lists both, to forget one from there too.
- **Changes to the links** take turns under a Web Lock that the background and the pages share
  (`src/fill/links.ts`), as each reads them and writes them back: filling a code in one tab while
  removing a site in the settings, or removing two sites in quick succession, keeps both changes.
- **A service the phone removes,** or stops sharing, takes its links and hidden sites with it once
  the browser accepts a version of the vault without it. Not while the vault has a service this
  version of the extension cannot read, as that may be the one linked.
- **A service's first fill** on any site is confirmed too, showing the site's address: a matching
  name proves nothing, as "GitHub" names github.top as well as github.com. Once confirmed, the
  service is linked there and filled with one click.
- **Frames:** codes go into the top page, or a frame from the same host or one within it
  (`auth.example.com` on `example.com`). That is narrower than the same site, which would need the
  public suffix list. The background decides from what the browser says about the frame and its
  tab, never from what a page says, and gives each menu a random name that only the extension's
  menu page in that tab can claim, once (`src/fill/menus.ts`).

## Keeping the copy current

The extension downloads the vault (protocol §7.2, `src/sync/sync.ts`) when the browser starts,
every 15 minutes, and each time the popup opens. Each request carries the version it has, so an
unchanged vault costs one small answer (`304`). A newer version replaces the copy only if its
version is higher than the one accepted, it opens with the vault key, and its payload is one this
extension reads. The vault key is under the lock, so a version downloaded while locked is kept
aside, still sealed, and checked at the next unlock. A download larger than a vault can be
(1,044,520 bytes), or of a length no vault has, is refused before anything is kept, and reading
stops there. The background and the popup may both be checking a version: the copy and the
version accepted are written together, and only over a lower version.

What the popup says when something is wrong:

| What happened | What it says |
| --- | --- |
| The relay sent an older version than the one accepted | It was ignored, and the relay may be holding back updates. |
| The vault does not open, or is not a vault | It was ignored; the codes are the ones from before. |
| The payload is in a newer format | Update the extension. |
| The relay no longer knows this browser (`401`, `404`) | Remove it in CometOTP, then disconnect and pair again, which **Disconnect and pair again** does. The copy is kept until then. |
| The relay cannot be reached for 30 minutes | The codes are from the last copy downloaded. |
| The phone removed this browser (`410`) | It was disconnected: everything the pairing kept is deleted. |

## Settings

The settings page (`settings/settings.html`, `src/settings/`) opens in a tab, from **Settings** in
the popup or from the browser's own menu for the extension. A tab, unlike the popup, stays open
while Firefox shows the passkey and permission prompts.

- **This browser:** what it is paired with and since when, and the relay it uses.
- **Name:** the name the phone shows when pairing, such as "Chrome on macOS" unless the person
  chooses another, in at most 64 bytes as the pairing code carries it. The phone keeps the name it
  was given: renaming a paired browser happens in CometOTP, in Connected extensions.
- **Sites:** the sites each service was filled on, where the menu offers it first, and those it
  was taken off, each with a button to forget it, and how many there are. Past the first 20 a
  search finds them, by the service's name or tags or the site's address, and **Show all** lists
  the rest. Forgetting one takes out its row only and moves focus to the next. They are sealed
  under the local key, so the list needs the extension unlocked.
- **Disconnect** (protocol §7.2) deletes the vault on the relay with the read token, then
  everything the pairing kept here (its details, the copy and the sites filled or hidden), even when the
  relay cannot be reached. The phone gets `410` at its next upload and shows the browser as disconnected.
  If the relay could not be reached, the page says to remove the browser on the phone too. A relay
  that no longer knows the browser (`401`, `404`) has nothing left to delete, so that counts as
  done. The password and the settings stay, to pair again.
- **Lock after** 1, 5, 15 (the default), 30 or 60 minutes, or 4 hours without input. The
  background applies it each time it starts, and the page at once.
- **Also lock when this computer locks,** on unless turned off; Chromium only, as Firefox does not
  say when the computer locks. A computer that locks its screen a few minutes after its display
  sleeps would otherwise cut every longer time short. Turned off, the chosen time goes on
  counting while the computer is locked.
- **Change the password,** given the current one. M stays the same and is sealed again under a key
  from the new password and a new salt, so nothing sealed under M changes, and a passkey keeps
  working. It works locked or unlocked.
- **Passkey:** add, replace or remove one. Adding seals M, so it needs the extension unlocked.
- **Fill codes into sites:** on and off (see above).
- **Usage statistics:** off unless the person turns them on (see below).
- **Updates** (`src/settings/update.ts`): a copy from a store updates itself on the browser's
  schedule, Chrome within hours and Firefox within a day. **Check for updates** asks the store at
  once (`runtime.requestUpdateCheck`); when the browser has downloaded a newer version
  (`runtime.onUpdateAvailable`), the page restarts the extension to install it, which locks it as
  quitting the browser does. The page listens for that only while it is open, since Firefox holds
  an update back for as long as anything listens. Firefox has not implemented asking the store, so
  there the page says how to check from its Add-ons Manager instead; the load test checks that
  Chromium has `runtime.requestUpdateCheck` and Firefox does not. A copy loaded from a folder says it
  cannot update itself, as `management.getSelf` reports it as a development install; that needs no
  permission.

## Usage statistics

Off until the person turns them on in the settings ([privacy policy](../docs/privacy.md)).
Turning them on makes a random id, kept with the other records; turning them off deletes it, so
nothing that tells the browser apart exists without consent. Firefox has a switch of its own for
this data (`technicalAndInteraction`, optional in the manifest, and maybe on from install), which
must be on too: the settings ask Firefox when it is off, and the background checks it before each
message.

When on, the background (`src/usage/`) tells Google Analytics, through the Measurement Protocol at
Google's endpoint that collects in the EU, about five things: the popup opening, a code copied or
filled, the browser paired or disconnected. Pages ask the background with a message, which it
takes only from the extension's own pages. Each event carries the extension's version, the
browser's family, the random id and a session that ends after 30 minutes without events, and
marks consent for ads as denied. Nothing about services, codes or sites is sent. Manifest V3 runs
no code from elsewhere, so this is plain `fetch`, not Google's tag, and Google's endpoint allows
the extension's origin, so no host permission is needed.

The stream's id and secret are in `src/usage/measurement.ts`. The secret ships in the package, so
anyone could send made-up events with it; that would skew the numbers and nothing else. Without a
secret the settings do not offer usage statistics. The load test checks that they are off, and
never turns them on.

## Pairing

**Pair with your phone** in the popup opens a tab (`pair/pair.html`), which stays open while you
use your phone. It does the browser's side of protocol §3.4 (`src/pair/pairing.ts`):

1. It makes a pairing channel on the relay and shows its code as a QR code, with a new one each
   time it expires unanswered (two minutes).
2. When CometOTP scans it and says hello, it checks the hello and shows the six digits and the
   phone's name: **My phone shows the same code** or **Cancel**. It watches for the phone
   cancelling meanwhile.
3. On the confirm, it waits for the phone to send the vault's details. It keeps them as
   protocol §8 says, then says done (up to three times, a second apart, while the relay cannot be
   reached) and downloads the vault, checking that it opens.

Every failure says what happened and what to do: the relay cannot be reached, someone cancelled
on either side, it took too long, or a message could not be verified, which may mean someone else
scanned the code. Nothing is kept unless the pairing finishes: if done cannot be said, the phone
cancels, and the details kept are deleted again.

A browser that is paired already is not paired again: the page says with which phone, and offers
**Disconnect and pair again**, for a browser the relay no longer knows, say.

**The relay** is the official one, `https://relay.gigabytedevelopers.com`, unless you choose your
own under the code ([running your own](../docs/self-hosting.md)). Its address goes to the phone in
the code. http is accepted for this computer and the local network, for testing; CometOTP accepts
it only in its debug builds.

The QR code is drawn by [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator)
2.0.4 (MIT), whose published ES module build is copied in unchanged, its licence in its header,
under `lib/qrcode-generator/`.

## The lock

The extension keeps everything private sealed under a random 32-byte local key M, with AES-256-GCM
([protocol §8](../docs/protocol.md#8-storage-in-the-browser-informative), `src/lock/`):

- **On disk (IndexedDB):** M sealed under a key from Argon2id over the password (64 MiB, 3 passes,
  a random 16-byte salt; the password NFC-normalized), and later whatever is sealed under M.
  Without the password, nothing there opens, and each guess costs 64 MiB and three passes.
- **While unlocked:** M in `storage.session`, which is in memory only, closed to content scripts,
  and cleared when the browser quits.
- **Locking** takes M out of memory: after 15 minutes without input (or the time chosen in the
  settings), when the computer locks unless that is turned off in the settings
  (Firefox does not report this, so there the idle time applies), when the browser quits, and
  with **Lock now**. An open popup drops its codes at once, wherever the lock came from, and the
  settings page shows what it can while locked.
- **Idle time:** the browser says "idle" by the threshold the extension gave it, which goes back
  to its default of a minute whenever the extension reloads (an update), until the background
  sets it again. So before locking for idleness the background asks `idle.queryState` with the
  chosen time, and locks only if there really has been no input that long. While the computer is
  locked the browser reports "locked", never "idle"; with locking with the computer turned off, an
  alarm counts the chosen time from then instead, and coming back cancels it.
- **Why it locked:** each lock that ends an unlocked time keeps why and when (after the chosen
  time, the computer locking, or **Lock now**), outside M, and the locked popup says so. No reason
  kept means the browser cleared M itself, as when it quits or the extension updates. Unlocking
  forgets it.
- **Setup** asks for at least 10 characters and a password the meter rates at least fair. The
  meter is a rough estimate (`src/lock/strength.ts`): it catches common passwords and their
  usual variants, repeats and runs.
- **Forgot the password?** **Reset the extension** forgets it and everything the extension keeps.
  First it deletes the vault on the relay, as Disconnect does, with the read token, which is
  outside the lock; it waits five seconds at most for that. The phone keeps everything, so the
  browser is paired again afterwards.
- **A passkey** can unlock instead of the password: Touch ID, Windows Hello, a phone or a security
  key (`src/lock/passkey.ts`). The extension asks it, with the person verified, for its WebAuthn
  PRF output on a fixed input, and seals a second copy of M under a key from that output (HKDF).
  Only the authenticator can produce it; nothing is sent anywhere. The relying party is the
  extension itself (no RP ID is given, so no host permission is needed). The option appears only
  where the browser reports PRF support, and the password always keeps working. It is added on
  the settings page. To unlock with it in Firefox, which closes extension popups when the passkey
  prompt appears (Mozilla bug 2026687), the popup opens a tab.

Argon2id comes from [hash-wasm](https://github.com/Daninet/hash-wasm) 4.12.0 (MIT), as
WebCrypto has none: its published ES module build is copied into the extension unchanged, with
its licence, under `lib/hash-wasm/`. It runs as WebAssembly, which the content security policy
allows ('wasm-unsafe-eval'); eval of JavaScript stays forbidden. The tests check it against the
reference implementation's test vector and against keys from Node's own Argon2id.

## Building

```bash
npm ci
npm run build --workspace @cometotp/protocol
npm run build --workspace @cometotp/extension
```

That writes, under `extension/dist/`:

| Path | What it is |
| --- | --- |
| `chromium/`, `firefox/` | Each build unpacked, to load into the browser for testing. |
| `cometotp-chromium-<version>.zip`, `cometotp-firefox-<version>.zip` | The same files, zipped for the stores. |

Nothing is bundled or minified: the scripts in the zips are what `tsc` wrote, so store reviewers
can read them as they are. The zips are deterministic, so the same source always gives the same
bytes, on any machine: entries are sorted, dated 1980-01-01 and stored uncompressed, as compressed
ones would depend on the version of zlib that Node bundles. Browsers cannot resolve package names, so the build copies the packages the extension
imports into `lib/` and points the imports there: `@cometotp/protocol`, and the published builds
of hash-wasm and qrcode-generator, unchanged.

To try a build by hand:

- **Chrome:** `chrome://extensions` → turn on **Developer mode** → **Load unpacked** →
  `extension/dist/chromium`.
- **Firefox:** `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on…** → any file in
  `extension/dist/firefox`.

## Releasing

A release comes from a signed tag `extension-vX.Y.Z`: `extension-release.yml` builds and checks
it, and the GitHub release and the store uploads are made from what it built
([.github/RELEASING.md](../.github/RELEASING.md)). What the stores show is in
[store/README.md](store/README.md), with the screenshots in `store/screenshots/` and the Chrome Web
Store's promo tile in `store/promo-tile/`, and the privacy policy is
[docs/privacy.md](../docs/privacy.md).

## How the two builds differ

Only in `manifest.json` (`tools/manifest.ts`):

- **Chromium** runs the background as a module service worker and needs Chrome 120 or later.
- **Firefox** runs it as module background scripts, and needs Firefox 140 or later (the extended
  support release that knows `data_collection_permissions`). Its id is
  `cometotp@gigabytedevelopers.com`, which cannot change once the extension is on
  addons.mozilla.org. It declares that no data is required, as nothing leaves the browser except
  to the relay, which is how the extension works; and technical and interaction data as optional,
  for the usage statistics the person may turn on.

## Permissions

`ALLOWED_PERMISSIONS` in `tools/manifest.ts` lists the ones the extension may request, and the
package check refuses a build that asks for anything else, host permissions included. Browsers
may show them to people when they install, so each one is argued for in the pull request that
adds it:

| Permission | Why |
| --- | --- |
| `activeTab` | To read the address of the tab in front when the person opens the popup, and only that tab's, so the popup puts that site's codes first. |
| `alarms` | To download the vault every 15 minutes, as the background does not stay running. |
| `idle` | To lock after 15 minutes without input, and when the computer locks. |
| `scripting` | To run the content script for filling codes, once access to sites is granted. |
| `storage` | For `storage.session`, which holds the local key in memory while unlocked. |

None shows a warning when installing. Chrome with Enhanced protection may still say that the
extension is not trusted, but that is about the publisher's record in the Chrome Web Store, not a
permission ([README](../README.md#if-chrome-says-the-extension-is-not-trusted)). The relay needs
no host permission: it allows any origin (protocol §6.1). Neither does Google Analytics' endpoint,
for usage statistics.

Access to sites is an optional host permission (`OPTIONAL_HOSTS`): https sites, and http on this
computer for testing. The extension asks for it only when someone turns on filling codes into
sites, and the background runs the content script exactly while it is granted.

Pages may load four files from the extension (`WEB_ACCESSIBLE`): the content script's three
modules, which a content script imports from the page's side, and the menu page. So a page can
tell that the extension is installed, and nothing more.

The pages' content security policy allows only the extension's own scripts, and WebAssembly for
Argon2id: nothing inline, nothing remote, no `eval` of JavaScript.

## Checks

```bash
npm test --workspace @cometotp/extension       # builds, then runs the tests
npm run lint --workspace @cometotp/extension   # checks the built packages
npm run load-test --workspace @cometotp/extension
```

- **Typecheck:** `tsc` with strict settings, unused code and missing returns included. The browser
  APIs used are declared by hand in `src/chrome.d.ts`, so the list shows what the extension
  touches and no types package is needed.
- **Tests** (`test/`): the manifests, the zip writer (read back by a reader written from the
  format's description), what each package holds, the lock's cryptography, the strength estimate,
  the browser's name, how the popup writes codes and times, which downloaded vaults may replace
  the copy, which fields get the button (fields modelled on GitHub's, Google's, Microsoft's,
  AWS's and Amazon's sign-in pages, and fields that only look like them), which sites and frames
  may be filled and what the menu offers there, when a click in the menu counts, when the background
  asks before filling and who may answer, the settings' choices (lock times, and names the
  pairing code can carry), what usage statistics may send and how, a new password around the same
  local key, and pairing. Pairing runs against a relay kept in memory and a phone that does its
  side with the protocol package: the happy path, a code that expires unanswered, and every way it
  can fail. The lock and the downloads run over an IndexedDB and a storage.session kept in memory
  (`test/fake-browser.ts`), with a relay answering in place of `fetch`: setting up, unlocking, a new
  password, a passkey and a reset; a version kept aside while locked, one with a made-up number,
  rollbacks, `401`, `404` and `410`, downloads too large to be a vault, and Disconnect. The same
  IndexedDB can hold a write back, as if what made it were slow, to check changes that overlap: a
  passkey removed during a password change, and the background and the popup accepting versions
  at once.
- **Package check** (`tools/check.ts`), the extension's lint. It checks that the manifest asks for no
  permission outside `ALLOWED_PERMISSIONS`, for access to sites only as `OPTIONAL_HOSTS`, exposes
  to pages only `WEB_ACCESSIBLE`, keeps the content security policy, and names only files that
  exist. The content script's modules must import only modules pages may load. It also checks
  that pages run no inline script or handler and load nothing from elsewhere, and that scripts use
  no `eval`, string timers, `document.write` or HTML injection and import only files in the
  package.
- **Load test** (`tools/load-test.ts`): loads each build into a real browser, in a throwaway profile,
  and waits for its popup to reach its background. Then it uses the lock through the popup: it
  sets a password, checks that the local key is only in memory and that the record on disk holds
  neither it nor the password, locks and reloads, tries a wrong password, and unlocks again to
  the same key. In Chrome it then attaches a virtual authenticator with PRF, adds a passkey on
  the settings page, and unlocks with it in the popup to the same key; an authenticator without
  PRF is refused, and the password still works. WebDriver BiDi has no virtual authenticator yet,
  so in Firefox it only checks whether passkeys are offered. On the settings page it checks that
  usage statistics are off with no id kept, that the build, loaded from a folder, says it cannot
  update itself, and that only Chromium can be asked to check its store, chooses a lock time (the
  popup must then say it),
  names the browser (the stand-in phone below checks the name in the pairing code), and changes
  the password: a wrong current one is refused, the old
  one stops unlocking and the new one unlocks to the same key, with the passkey kept. Then, in
  both browsers, it starts the relay from this repository
  and pairs through it with a stand-in phone that reads the code from the page. It checks the
  six digits, uploads a vault and finishes. The page must end paired with that vault's service,
  and the vault key must be kept sealed. The popup must then show that service's code as the
  protocol package computes it. The phone adds a Steam service and uploads again, and the popup
  must show both codes. When the local key leaves storage.session, as when the background locks,
  the open popup must show its lock with no codes left. Last, the phone deletes the vault, and the
  popup must say it removed the browser, with the pairing and the copy gone. Before that, it
  fills codes into a page it serves
  under a strict content security policy: the code field gets the button and the email field does
  not; the menu lists every service, a search narrows them to the service, and choosing it opens
  the window that asks about the site: cancelling there fills nothing, and confirming fills the
  field with its code; six one-digit
  boxes get a digit each from the service, now linked and offered first, without asking; in Chrome,
  pages that make the menu transparent or cover it get no code from the same choice, which asks in
  the window instead; taken off the site, it is
  listed among the rest again and the settings page lists no site; a frame from the same
  host gets the button and one from another host does not; Escape closes the menu. Neither
  browser, driven this way, can answer the prompt for access to sites or click in the popup as a
  person would, so both load a copy of the build that has access already. In Firefox, which lets
  an extension give such access back, **Turn off** must then remove the button. Last, it pairs
  again and disconnects from the settings page: the pairing, the copy and the sites kept must be
  gone, and the stand-in phone's next upload must get `410`. Chrome is driven through the
  DevTools protocol (`Extensions.loadUnpacked`), Firefox through WebDriver BiDi
  (`webExtension.install`). A browser that is not installed is skipped, except in CI, which runs
  both.

There is no ESLint: TypeScript's strict checks and the package check cover what matters here,
and the repository adds no dependency it can do without.
