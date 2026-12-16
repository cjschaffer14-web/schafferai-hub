# AdSense on schafferai.com

Publisher ID: `ca-pub-3186388156350962` (account owned by the work account).

## How ads get onto pages

There are two independent ways, and both work from this static repo with no
build step, server, Mac or AI tool:

1. **Auto ads.** Every public page loads Google's `adsbygoogle.js` with the
   publisher ID in `<head>`. Once the AdSense account is approved and Auto ads
   is switched on for schafferai.com (AdSense > Ads > By site), Google places
   ads on its own. No site change is needed.
2. **Reserved ad boxes.** Pages have `<aside class="ad-section">` boxes holding
   an `<ins class="adsbygoogle">`. The shared `/ads.js` loader:
   - loads a box only when its `<ins>` has the real publisher ID and a real
     10-digit ad unit ID in `data-ad-slot`;
   - hides every other box, so visitors never see an empty "Advertisement"
     space;
   - hides a box that AdSense reports as unfilled.

   To turn a box on, create a display ad unit in AdSense > Ads > By ad unit
   and put its ID in that box's `data-ad-slot`. Nothing else changes.

## Who owns which files

| Files | Owner / writer |
| --- | --- |
| `ads.txt`, `<head>` AdSense tags, `robots.txt`, trust pages (`/about/`, `/contact/`, `/privacy/`), homepage | schafferai-hub publishing path (work account). Write no second `ads.txt` anywhere. |
| New microsites under `apps/ tools/ calculators/ checklists/ guides/ compare/ playbooks/ explainers/ trackers/ benchmarks/ directories/ resources/`, plus `sitemap.xml` and `microsites.json` entries | Work-account microsite engine (`PublicApps.gs` in personal-business-manager), which commits through the GitHub contents API. |
| `ads.js`, `test-ads-units.cjs`, this file | Shared ad loader. Change through a pull request. |

The microsite engine checks that a page has an ad container but does not yet
add `/ads.js` or real ad unit IDs. Until it does, a newly published microsite
gets ads only from Auto ads, and its reserved boxes stay empty (they show as
empty space if `/ads.js` is not on the page). The engine change is to add
`<script defer src="/ads.js"></script>` before `</body>` and never emit a
`data-ad-slot` that is not a real unit ID or a `data-ad-client` other than the
publisher ID above.

## Checks

```sh
node --test test-ads-units.cjs test-adsense-microsites.cjs
```

## Record

- 2026-12-15 12:48 ET: commit 1d9f04d (#12) added `ads.txt`, head tags, trust
  pages and the pilot microsites with reserved boxes (no ad unit IDs).
- 2026-12-15 21:04 ET: the microsite engine published
  `calculators/local-service-dispatch-roi` with two boxes using a placeholder
  publisher ID (`ca-pub-schafferai-demo`), invented unit IDs and placeholder
  advertisement text.
- 2026-12-16 (this change): `/ads.js` added and loaded on the four pages with
  boxes; the calculator's boxes corrected to the real publisher ID with the
  invented unit IDs and placeholder text removed; offline tests added.
- AdSense mail to the work account as of 2026-12-16 04:00 UTC: "Welcome to
  AdSense" (2026-12-15 16:28 UTC) asking for a payment address and phone
  verification; "A new user has been added" (2026-12-15 19:21 UTC). No site
  review result yet.
