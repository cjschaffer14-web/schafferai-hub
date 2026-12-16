/*
 * SchafferAI ad loader (static, no build step, no server).
 *
 * Every page already loads Google's adsbygoogle.js in <head>. That is all
 * Auto ads needs. This file only handles the manual ad boxes
 * (<ins class="adsbygoogle"> inside an .ad-section):
 *
 *  - A box whose <ins> has our publisher ID and a real ad unit ID
 *    (data-ad-slot, 10 digits, created in AdSense > Ads > By ad unit)
 *    is asked to load an ad.
 *  - A box with no real ad unit ID, or a different publisher ID, is hidden,
 *    so visitors never see an empty "Advertisement" box. Auto ads can still
 *    place ads elsewhere on the page.
 *  - A box that AdSense reports as unfilled is hidden too.
 *
 * To turn a reserved box into a live ad unit, put its unit ID in
 * data-ad-slot. Nothing else needs to change. See ADSENSE.md.
 */
(function () {
  'use strict';
  var PUBLISHER = 'ca-pub-3186388156350962';
  var SLOT_PATTERN = /^\d{10}$/;

  function boxFor(ins) {
    return (ins.closest && ins.closest('.ad-section')) || ins.parentElement || ins;
  }

  function hide(ins, reason) {
    var box = boxFor(ins);
    box.hidden = true;
    // Page CSS often sets display on .ad-section, which would override [hidden].
    if (box.style) box.style.display = 'none';
    box.setAttribute('data-ad-state', reason);
  }

  function isReady(ins) {
    return ins.getAttribute('data-ad-client') === PUBLISHER &&
      SLOT_PATTERN.test(ins.getAttribute('data-ad-slot') || '');
  }

  function watchUnfilled(ins) {
    if (typeof MutationObserver !== 'function') return;
    var observer = new MutationObserver(function () {
      if (ins.getAttribute('data-ad-status') === 'unfilled') {
        hide(ins, 'unfilled');
        observer.disconnect();
      }
    });
    observer.observe(ins, { attributes: true, attributeFilter: ['data-ad-status'] });
  }

  function run(root) {
    var units = (root || document).querySelectorAll('ins.adsbygoogle');
    var loaded = 0;
    for (var i = 0; i < units.length; i++) {
      var ins = units[i];
      if (ins.getAttribute('data-adsbygoogle-status')) continue;
      if (!isReady(ins)) {
        hide(ins, 'awaiting-ad-unit');
        continue;
      }
      watchUnfilled(ins);
      try {
        (window.adsbygoogle = window.adsbygoogle || []).push({});
        loaded++;
      } catch (err) {
        hide(ins, 'error');
      }
    }
    return loaded;
  }

  if (typeof module === 'object' && module.exports) {
    module.exports = { run: run, isReady: isReady, PUBLISHER: PUBLISHER };
  }
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', function () { run(document); });
    } else {
      run(document);
    }
  }
})();
