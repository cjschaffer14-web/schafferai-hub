/*
 * SchafferAI Prompt Builder v3: a minimal, never-ending question flow.
 * The prompt sits on top and grows with each answer. The questions never run
 * out: task questions, then general ones, then priorities, then details, then
 * refining questions, then endless "which matters more" questions.
 * Every question is multiple choice, with a box to write your own answer.
 * Runs entirely in the browser. Pure functions are exported for node tests.
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root && root.document) {
    root.PromptBuilder = api;
    var go = function () { if (root.PROMPT_LIBRARY) root.PromptBuilderApp = api.mount(root.document, root.PROMPT_LIBRARY, root); };
    if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', go); else go();
  }
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  var GEMINI_URL = 'https://gemini.google.com/app';
  var MAX_URL_PROMPT = 6000;

  function upperFirst(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  function lowerFirst(s) { return s && !/^[A-Z]{2}/.test(s) && !/^I\b/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s; }
  function endStop(s) { s = String(s).trim(); return /[.!?)\]]$/.test(s) ? s : s + '.'; }
  function joinList(items) {
    if (items.length <= 1) return items.join('');
    return items.slice(0, -1).join(', ') + ' and ' + items[items.length - 1];
  }
  function optText(o) { return o.t || o.l; }
  function clean(s) { return String(s || '').replace(/\s+/g, ' ').trim(); }

  // The list of questions for a task, in order, before the endless "more" box.
  function questionsFor(task, lib) {
    var list = [];
    if (task.fill) {
      var fq = { id: 'fill', label: task.fill.label, q: task.fill.q, hint: task.fill.hint, fill: true };
      if (task.fill.options) fq.options = task.fill.options; else fq.open = true;
      list.push(fq);
    }
    var seen = {};
    task.questions.forEach(function (q) { seen[q.id] = true; list.push(q); });
    lib.general.forEach(function (q) { if (!seen[q.id]) list.push(q); });
    return list.concat(lib.tradeoffs, lib.details);
  }

  // The k-th combination (0-based) of `size` items out of `count`, in order.
  function combination(count, size, k) {
    var out = [], start = 0;
    for (var pos = 0; pos < size; pos++) {
      for (var i = start; i < count; i++) {
        var rest = choose(count - i - 1, size - pos - 1);
        if (k < rest) { out.push(i); start = i + 1; break; }
        k -= rest;
      }
    }
    return out;
  }
  function choose(n, r) { if (r < 0 || r > n) return 0; var v = 1; for (var i = 1; i <= r; i++) v = v * (n - r + i) / i; return Math.round(v); }

  // Extra question number k (1-based) after the fixed list. Refining questions first,
  // then "which matters more" over pairs, trios and fours of qualities. Never repeats.
  function moreAt(lib, k) {
    var m = lib.more, id = m.id + '-' + k;
    var refine = m.refine || [];
    if (k <= refine.length) {
      var r = refine[k - 1], copy = {};
      Object.keys(r).forEach(function (key) { copy[key] = r[key]; });
      copy.id = id; copy.more = true;
      return copy;
    }
    var j = k - refine.length - 1, qs = m.qualities || [];
    for (var size = 2; size <= 4; size++) {
      var total = choose(qs.length, size);
      if (j < total) {
        var names = combination(qs.length, size, j).map(function (i) { return qs[i]; });
        var all = joinList(names);
        var opts = names.map(function (nm) {
          return { l: upperFirst(nm), t: size === 2 ? nm + ' matters more than ' + names.filter(function (x) { return x !== nm; })[0] : 'of ' + all + ', ' + nm + ' matters most' };
        });
        opts.push({ l: size === 2 ? 'Both equally' : 'All equally', t: 'treat ' + all + ' as equally important' });
        return { id: id, label: 'Priority: ' + all, q: size === 2 ? 'Which matters more: ' + names[0] + ' or ' + names[1] + '?' : 'Which matters most: ' + joinList(names).replace(/ and ([^,]+)$/, ' or $1') + '?', options: opts, tradeoff: true, more: true };
      }
      j -= total;
    }
    return { id: id, label: m.label, q: 'Anything else the AI should know?', options: [{ l: 'No, that is everything', t: 'that is everything; go ahead' }], more: true };
  }

  // Question number n (0-based). Never runs out: past the list come the extra questions.
  function questionAt(task, lib, n) {
    var list = questionsFor(task, lib);
    if (n < list.length) return list[n];
    return moreAt(lib, n - list.length + 1);
  }

  // An answer is { pick: [indexes] } or { text: '...' } or { unsure: true }.
  function answerText(q, a) {
    if (!a) return '';
    if (a.text && clean(a.text)) return clean(a.text);
    if (a.pick && a.pick.length) {
      var parts = a.pick.map(function (i) { return q.options && q.options[i] ? optText(q.options[i]) : ''; }).filter(Boolean);
      return parts.length ? joinList(parts.map(function (p, i) { return i ? lowerFirst(p) : p; }).map(function (p) { return p.replace(/[.]$/, ''); })) : '';
    }
    return '';
  }

  function buildSections(task, lib, answers, count) {
    answers = answers || {};
    var n = Math.max(count || 0, 0);
    var qs = [];
    var list = questionsFor(task, lib);
    var total = Math.max(n, list.length);
    for (var i = 0; i < total; i++) qs.push(questionAt(task, lib, i));
    Object.keys(answers).forEach(function (id) {
      if (/^more-\d+$/.test(id) && !qs.some(function (q) { return q.id === id; })) qs.push(moreAt(lib, parseInt(id.slice(5), 10)));
    });

    var goal = task.goal;
    var details = [], unsure = [], priorities = [], notes = [];
    qs.forEach(function (q) {
      var a = answers[q.id];
      if (!a) return;
      if (q.fill) {
        var f = a.text && clean(a.text) ? clean(a.text) : lowerFirst(answerText(q, a)).replace(/[.]$/, '');
        if (f) goal = goal.replace(/\[[^\]]+\]/, function () { return f; });
        return;
      }
      if (a.unsure) { unsure.push(q.label); return; }
      var t = answerText(q, a);
      if (!t) return;
      if (q.tradeoff && !a.text) priorities.push(endStop(upperFirst(t)));
      else if (q.open) notes.push(q.label + ': ' + endStop(t));
      else details.push(q.label + ': ' + endStop(upperFirst(t)));
    });

    var paste = !!task.needsPaste || Object.keys(answers).some(function (id) {
      var q = qs.filter(function (x) { return x.id === id; })[0];
      return q && /pasted at the end/.test(answerText(q, answers[id]));
    });

    var s = [];
    s.push({ key: 'role', lines: ['You are ' + task.role + '.'] });
    s.push({ key: 'goal', lines: [endStop(goal)] });
    if (details.length) s.push({ key: 'details', heading: 'Details', lines: details.map(function (d) { return '- ' + d; }) });
    if (priorities.length) s.push({ key: 'priorities', heading: 'What matters most', lines: priorities.map(function (d) { return '- ' + d; }) });
    if (notes.length) s.push({ key: 'notes', heading: 'More from me', lines: notes.map(function (d) { return '- ' + d; }) });
    if (unsure.length) s.push({ key: 'unsure', heading: 'Choose these for me, and state each choice in one line at the end', lines: unsure.map(function (u) { return '- ' + u; }) });
    s.push({ key: 'rules', heading: 'Rules', lines: lib.rules.concat(task.pitfalls).map(function (r) { return '- ' + r; }) });
    s.push({ key: 'deliver', heading: 'Give me now', lines: [task.deliverable] });
    if (paste) s.push({ key: 'paste', heading: 'Material', lines: ['[Paste it here]'] });
    return s;
  }

  function sectionsToText(sections) {
    return sections.map(function (s) { return (s.heading ? s.heading + ':\n' : '') + s.lines.join('\n'); }).join('\n\n');
  }
  function buildPrompt(task, lib, answers, count) { return sectionsToText(buildSections(task, lib, answers, count)); }
  function wordCount(text) { var m = String(text).match(/\S+/g); return m ? m.length : 0; }

  function aiLinks(prompt) {
    var enc = encodeURIComponent(prompt);
    var fits = enc.length <= MAX_URL_PROMPT;
    return {
      gemini: GEMINI_URL,
      claude: fits ? 'https://claude.ai/new?q=' + enc : 'https://claude.ai/new',
      chatgpt: fits ? 'https://chatgpt.com/?q=' + enc : 'https://chatgpt.com/',
      prefilled: fits
    };
  }

  // ---------- DOM ----------
  function el(doc, tag, attrs, kids) {
    var n = doc.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (k === 'text') n.textContent = v;
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v);
    });
    (kids || []).forEach(function (c) { if (c) n.appendChild(c); });
    return n;
  }

  function copyText(doc, win, text) {
    var ok = false;
    try {
      var ta = el(doc, 'textarea', { readonly: true, 'aria-hidden': 'true', style: 'position:fixed;top:-1000px;opacity:0' });
      ta.value = text; doc.body.appendChild(ta); ta.select();
      ok = !!(doc.execCommand && doc.execCommand('copy'));
      doc.body.removeChild(ta);
    } catch (e) { ok = false; }
    try { if (win && win.navigator && win.navigator.clipboard) { win.navigator.clipboard.writeText(text); ok = true; } } catch (e2) { /* keep execCommand result */ }
    return ok;
  }

  function mount(doc, lib, win) {
    var $ = function (id) { return doc.getElementById(id); };
    var box = $('pb-prompt'), textEl = $('pb-text'), meter = $('pb-meter'), status = $('pb-status');
    var qCount = $('pb-count'), qTitle = $('pb-q'), qHint = $('pb-hint'), optsEl = $('pb-options'), ownEl = $('pb-own'), navEl = $('pb-nav');
    if (!qTitle || !optsEl) return null;
    var state = { task: null, n: 0, answers: {}, pending: null };

    function announce(msg) { if (status) { status.textContent = ''; setTimeout(function () { status.textContent = msg; }, 20); } }

    function renderPrompt(changedKey) {
      if (!state.task) { box.hidden = true; return; }
      box.hidden = false;
      var sections = buildSections(state.task, lib, state.answers, state.n + 1);
      var text = sectionsToText(sections);
      textEl.textContent = '';
      var mark = null;
      sections.forEach(function (s) {
        var block = el(doc, 'div', { class: 'pb-sec' + (s.key === changedKey ? ' pb-new' : '') });
        if (s.heading) block.appendChild(el(doc, 'strong', { text: s.heading + ':' }));
        s.lines.forEach(function (line) { block.appendChild(el(doc, 'span', { class: 'pb-line', text: line })); });
        textEl.appendChild(block);
        if (s.key === changedKey) mark = block;
      });
      if (mark && textEl.scrollTo) {
        var top = mark.offsetTop - textEl.offsetTop - 12;
        try { textEl.scrollTo({ top: top, behavior: 'smooth' }); } catch (e) { textEl.scrollTop = top; }
      }
      meter.textContent = wordCount(text) + ' words';
      var links = aiLinks(text);
      $('pb-claude').href = links.claude; $('pb-chatgpt').href = links.chatgpt;
      state.text = text;
    }

    function sectionFor(q, a) {
      if (q.fill) return 'goal';
      if (a && a.unsure) return 'unsure';
      if (q.tradeoff && !(a && a.text)) return 'priorities';
      if (q.open) return 'notes';
      return 'details';
    }

    function advance(q) {
      var a = state.answers[q.id];
      state.n += 1;
      renderQuestion();
      renderPrompt(a ? sectionFor(q, a) : null);
      qTitle.focus();
    }

    function setAnswer(q, a) {
      if (a) state.answers[q.id] = a; else delete state.answers[q.id];
    }

    function renderTaskPicker() {
      qCount.textContent = 'Free prompt builder';
      qTitle.textContent = 'What do you want AI to do?';
      qHint.textContent = 'Pick one, or tap a rising bubble for a fresh idea. Each answer makes your prompt more exact.';
      optsEl.textContent = ''; optsEl.className = 'pb-options pb-tasks';
      ownEl.hidden = true; navEl.textContent = '';
      lib.tasks.forEach(function (t, i) {
        optsEl.appendChild(el(doc, 'button', { type: 'button', class: 'pb-opt', 'data-task': t.id, onclick: function () { pickTask(t); } }, [
          el(doc, 'span', { class: 'pb-key', text: i < 9 ? String(i + 1) : '' }), el(doc, 'span', { text: t.title })
        ]));
      });
    }

    function pickTask(t) {
      state.task = t; state.n = 0; state.answers = {};
      renderQuestion(); renderPrompt('goal');
      announce('Prompt started for: ' + t.title + '.');
      qTitle.focus();
    }

    function restart() { state.task = null; state.n = 0; state.answers = {}; box.hidden = true; renderTaskPicker(); qTitle.focus(); }

    function renderQuestion() {
      var q = questionAt(state.task, lib, state.n);
      var a = state.answers[q.id] || {};
      qCount.textContent = state.task.short + ' · question ' + (state.n + 1);
      qTitle.textContent = q.q;
      qHint.textContent = q.multi ? 'Pick all that apply, then press Next.' : (q.open ? 'Type it in, or skip.' : 'Tap one, or write your own below.');
      optsEl.textContent = ''; optsEl.className = 'pb-options';
      navEl.textContent = '';
      var input = $('pb-own-input');
      input.value = a.text || '';
      input.placeholder = q.hint || 'Or write your own answer';
      ownEl.hidden = false;

      if (!q.open) {
        q.options.forEach(function (o, i) {
          var on = (a.pick || []).indexOf(i) >= 0;
          optsEl.appendChild(el(doc, 'button', {
            type: 'button', class: 'pb-opt' + (on ? ' is-on' : ''), 'aria-pressed': q.multi ? String(on) : false,
            onclick: function () {
              if (q.multi) {
                var cur = (state.answers[q.id] && state.answers[q.id].pick) ? state.answers[q.id].pick.slice() : [];
                var k = cur.indexOf(i); if (k >= 0) cur.splice(k, 1); else cur.push(i);
                setAnswer(q, cur.length ? { pick: cur } : null);
                renderQuestion(); renderPrompt('details');
              } else { setAnswer(q, { pick: [i] }); advance(q); }
            }
          }, [el(doc, 'span', { class: 'pb-key', text: i < 9 ? String(i + 1) : '' }), el(doc, 'span', { text: o.l })]));
        });
        if (!q.tradeoff && !q.fill) optsEl.appendChild(el(doc, 'button', { type: 'button', class: 'pb-opt pb-opt-quiet' + (a.unsure ? ' is-on' : ''), text: 'Not sure, AI decides', onclick: function () { setAnswer(q, { unsure: true }); advance(q); } }));
      }

      if (state.n > 0) navEl.appendChild(el(doc, 'button', { type: 'button', class: 'pb-link', text: 'Back', onclick: function () { state.n -= 1; renderQuestion(); renderPrompt(null); qTitle.focus(); } }));
      if (q.multi) navEl.appendChild(el(doc, 'button', { type: 'button', class: 'pb-btn', text: 'Next', onclick: function () { advance(q); } }));
      navEl.appendChild(el(doc, 'button', { type: 'button', class: 'pb-link', text: 'Skip', onclick: function () { advance(q); } }));
      navEl.appendChild(el(doc, 'button', { type: 'button', class: 'pb-link', text: 'Start over', onclick: restart }));
      state.pending = q;
    }

    function submitOwn() {
      var q = state.pending; if (!q || !state.task) return;
      var v = clean($('pb-own-input').value);
      setAnswer(q, v ? { text: v } : null);
      advance(q);
    }
    $('pb-own-add').addEventListener('click', submitOwn);
    $('pb-own-input').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); submitOwn(); } });

    doc.addEventListener('keydown', function (e) {
      if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      var k = parseInt(e.key, 10);
      if (k >= 1 && k <= 9) { var b = optsEl.querySelectorAll('.pb-opt')[k - 1]; if (b) { e.preventDefault(); b.click(); } }
    });

    $('pb-gemini').addEventListener('click', function () {
      var ok = copyText(doc, win, state.text || '');
      announce(ok ? 'Copied. In Gemini, paste it (Ctrl+V or Cmd+V) and press Enter.' : 'Gemini is opening. Select the prompt above and copy it, then paste it into Gemini.');
    });
    $('pb-copy').addEventListener('click', function () {
      announce(copyText(doc, win, state.text || '') ? 'Copied to your clipboard.' : 'Select the prompt above and copy it.');
    });
    ['pb-claude', 'pb-chatgpt'].forEach(function (id) { $(id).addEventListener('click', function () { copyText(doc, win, state.text || ''); }); });
    $('pb-gemini').href = GEMINI_URL;

    // Start from an idea (a tapped bubble): pick its task and, when the idea is
    // one of the task's topic choices, answer that first question with it.
    function startIdea(taskId, optIndex) {
      var t = null;
      lib.tasks.forEach(function (x) { if (x.id === taskId) t = x; });
      if (!t) return false;
      pickTask(t);
      var q = questionAt(t, lib, 0);
      if (q.fill && typeof optIndex === 'number' && q.options && q.options[optIndex]) {
        setAnswer(q, { pick: [optIndex] });
        advance(q);
        announce('Started from the idea: ' + q.options[optIndex].l + '.');
      }
      return true;
    }

    renderTaskPicker();
    return { state: state, pickTask: pickTask, restart: restart, startIdea: startIdea };
  }

  return {
    questionsFor: questionsFor, questionAt: questionAt, answerText: answerText,
    buildSections: buildSections, sectionsToText: sectionsToText, buildPrompt: buildPrompt,
    wordCount: wordCount, aiLinks: aiLinks, moreAt: moreAt, mount: mount, GEMINI_URL: GEMINI_URL
  };
});
