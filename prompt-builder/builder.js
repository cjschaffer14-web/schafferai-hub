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
    // A media prompt goes to an image, video, music or voice tool, so the
    // questions for chat answers (length, tone, format) do not apply.
    if (task.media) return list;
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
  function moreAt(lib, k, task) {
    var m = task && task.more ? { id: 'more', label: task.more.label, refine: task.more.refine, qualities: task.more.qualities } : lib.more;
    var id = m.id + '-' + k;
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
    return moreAt(lib, n - list.length + 1, task);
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
      if (/^more-\d+$/.test(id) && !qs.some(function (q) { return q.id === id; })) qs.push(moreAt(lib, parseInt(id.slice(5), 10), task));
    });

    if (task.media) return mediaSections(task, qs, answers);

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

  // ---------- Media prompts ----------
  // The tool the prompt is for: the "Which tool" answer, or the task's first tool.
  function appFor(task, answers) {
    var apps = task.apps || [];
    if (!apps.length) return null;
    var tq = (task.questions || []).filter(function (q) { return q.tool; })[0];
    var a = tq && answers ? answers[tq.id] : null;
    if (a && a.pick && apps[a.pick[0]]) return apps[a.pick[0]];
    if (a && a.text) {
      var t = clean(a.text).toLowerCase();
      var hit = apps.filter(function (x) { return t.indexOf(x.name.toLowerCase()) >= 0 || t.indexOf(x.label.toLowerCase()) >= 0; })[0];
      if (hit) return hit;
    }
    return apps[0];
  }

  // Image, photo edit, video, song and voice prompts describe the result the
  // tool should make, in the order those tools read best: what, then how it
  // looks or sounds, then what to avoid.
  function mediaSections(task, qs, answers) {
    var app = appFor(task, answers);
    var goal = task.goal, details = [], unsure = [], ratio = '';
    qs.forEach(function (q) {
      var a = answers[q.id];
      if (!a || q.tool) return;
      if (q.fill) {
        var f = a.text && clean(a.text) ? clean(a.text) : lowerFirst(answerText(q, a)).replace(/[.]$/, '');
        if (f) goal = goal.replace(/\[[^\]]+\]/, function () { return f; });
        return;
      }
      if (a.unsure) { unsure.push(q.label.toLowerCase()); return; }
      var t = answerText(q, a);
      if (!t) return;
      if (q.id === 'aspect') { var m = t.match(/(\d+)\s*:\s*(\d+)/); if (m) ratio = m[1] + ':' + m[2]; }
      details.push(q.tradeoff && !a.text ? endStop(upperFirst(t)) : q.label + ': ' + endStop(upperFirst(t)));
    });
    var avoid = (task.avoid || []).slice();

    // Midjourney reads one line, with its settings at the end.
    if (app && app.params) {
      var line = endStop(goal).replace(/[.]$/, '');
      var bits = details.map(function (d) { return d.replace(/^[^:]+:\s*/, '').replace(/[.]$/, ''); }).filter(function (d) { return !/\d+:\d+/.test(d); });
      var mj = [line].concat(bits.map(lowerFirst)).join(', ');
      if (ratio) mj += ' --ar ' + ratio;
      var no = task.noWords || avoid;
      if (no.length) mj += ' --no ' + no.join(', ');
      return [{ key: 'goal', lines: [mj] }];
    }

    var s = [{ key: 'goal', lines: [endStop(goal)] }];
    if (details.length || unsure.length) {
      var lines = details.map(function (d) { return '- ' + d; });
      if (unsure.length) lines.push('- Your choice: ' + joinList(unsure) + '.');
      s.push({ key: 'details', heading: 'Details', lines: lines });
    }
    if (avoid.length) s.push({ key: 'avoid', lines: ['Avoid: ' + endStop(joinList(avoid))] });
    if (task.needsPaste) s.push({ key: 'paste', heading: 'Script', lines: ['[Paste your script here]'] });
    // Chat apps (Gemini, ChatGPT) sometimes ask first; tell them to just make it.
    if (app && (app.name === 'Gemini' || app.name === 'ChatGPT')) {
      s.push({ key: 'finish', lines: ['Make it now. Do not ask me any questions; where something is not stated, choose what works best.'] });
    }
    return s;
  }

  function sectionsToText(sections) {
    return sections.map(function (s) { return (s.heading ? s.heading + ':\n' : '') + s.lines.join('\n'); }).join('\n\n');
  }
  function buildPrompt(task, lib, answers, count) { return sectionsToText(buildSections(task, lib, answers, count)); }
  function wordCount(text) { var m = String(text).match(/\S+/g); return m ? m.length : 0; }

  // Where the main button goes for this task and prompt.
  // A chat prompt opens in Gemini unless the visitor picked another chat app
  // (by tapping its float at the ocean's surface).
  function openTarget(task, answers, prompt, prefer) {
    if (!task || !task.media) {
      if (prefer === 'Claude') return { name: 'Claude', url: aiLinks(prompt || '').claude };
      if (prefer === 'ChatGPT') return { name: 'ChatGPT', url: aiLinks(prompt || '').chatgpt };
      return { name: 'Gemini', url: GEMINI_URL };
    }
    var app = appFor(task, answers) || { name: 'Gemini', url: GEMINI_URL };
    var url = app.url;
    if (app.name === 'ChatGPT') url = aiLinks(prompt).chatgpt;
    return { name: app.name, url: url };
  }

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
    var box = $('pb-prompt'), textEl = $('pb-text'), status = $('pb-status');
    var qCount = $('pb-count'), qTitle = $('pb-q'), qHint = $('pb-hint'), optsEl = $('pb-options'), ownEl = $('pb-own'), navEl = $('pb-nav');
    if (!qTitle || !optsEl) return null;
    var state = { task: null, n: 0, answers: {}, pending: null, prefer: null };

    function announce(msg) { if (status) { status.textContent = ''; setTimeout(function () { status.textContent = msg; }, 20); } }

    function renderPrompt(changedKey) {
      if (!state.task) { box.hidden = true; return; }
      box.hidden = false;
      var sections = buildSections(state.task, lib, state.answers, state.n + 1);
      var text = sectionsToText(sections);
      textEl.textContent = '';
      var mark = null;
      if (changedKey && !sections.some(function (s) { return s.key === changedKey; })) changedKey = sections.length > 1 ? sections[1].key : sections[0].key;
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
      var links = aiLinks(text);
      $('pb-claude').href = links.claude; $('pb-chatgpt').href = links.chatgpt;
      var target = openTarget(state.task, state.answers, text, state.prefer);
      var go = $('pb-gemini');
      go.href = target.url; go.textContent = 'Copy and open ' + target.name;
      heading(target.name);
      state.target = target;
      var also = $('pb-also');
      if (also) also.hidden = !!state.task.media;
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

    // The builder is a ship: each answer turns its wheel, and the heading
    // names the AI the prompt will open in.
    var turn = 0;
    function heading(name) {
      var h = $('pb-heading');
      if (h) h.textContent = 'Steering to ' + name;
    }
    function steer() {
      var w = $('pb-wheel');
      turn += (Math.random() < 0.5 ? -1 : 1) * (40 + Math.random() * 50);
      if (w && w.style) w.style.transform = 'rotate(' + Math.round(turn) + 'deg)';
    }

    function setAnswer(q, a) {
      if (a) state.answers[q.id] = a; else delete state.answers[q.id];
      steer();
    }

    function renderTaskPicker() {
      qCount.textContent = 'Free prompt builder';
      qTitle.textContent = 'What do you want ' + (state.prefer || 'AI') + ' to do?';
      heading(state.prefer || 'Gemini');
      qHint.textContent = state.prefer ? 'Pick one. Your prompt opens in ' + state.prefer + ', filled in where it can be.' : 'Pick one, or tap a bubble for a fresh idea.';
      optsEl.textContent = ''; optsEl.className = 'pb-options pb-tasks';
      ownEl.hidden = true; navEl.textContent = '';
      lib.tasks.forEach(function (t) {
        optsEl.appendChild(el(doc, 'button', { type: 'button', class: 'pb-opt', 'data-task': t.id, title: t.title, onclick: function () { pickTask(t); } }, [
          el(doc, 'span', { text: t.chip || t.title })
        ]));
      });
    }

    function pickTask(t) {
      state.task = t; state.n = 0; state.answers = {};
      renderQuestion(); renderPrompt('goal');
      announce('Prompt started for: ' + t.title + '.');
      qTitle.focus();
    }

    function restart(keepApp) { state.task = null; state.n = 0; state.answers = {}; if (keepApp !== true) state.prefer = null; box.hidden = true; renderTaskPicker(); qTitle.focus(); }

    function renderQuestion() {
      var q = questionAt(state.task, lib, state.n);
      var a = state.answers[q.id] || {};
      qCount.textContent = state.task.short + ' · question ' + (state.n + 1);
      qTitle.textContent = q.q;
      qHint.textContent = q.multi ? 'Pick all that apply, then Next.' : (q.open ? 'Type it in, or skip.' : '');
      optsEl.textContent = ''; optsEl.className = 'pb-options';
      navEl.textContent = '';
      var input = $('pb-own-input');
      input.value = a.text || '';
      input.placeholder = q.hint || 'Write your own answer';
      // Answering is all taps. The typing box stays tucked away behind a quiet
      // "Write my own" chip, and opens by itself only for a question with no
      // choices or when this question already has a typed answer.
      ownEl.hidden = !(q.open || a.text);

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
          }, [el(doc, 'span', { text: o.l })]));
        });
        if (!q.tradeoff && !q.fill) optsEl.appendChild(el(doc, 'button', { type: 'button', class: 'pb-opt pb-opt-quiet' + (a.unsure ? ' is-on' : ''), text: task_unsureLabel(state.task), onclick: function () { setAnswer(q, { unsure: true }); advance(q); } }));
        if (ownEl.hidden) optsEl.appendChild(el(doc, 'button', { type: 'button', class: 'pb-opt pb-opt-write', text: 'Write my own', onclick: function () { ownEl.hidden = false; this.hidden = true; input.focus(); } }));
      }

      if (state.n > 0) navEl.appendChild(el(doc, 'button', { type: 'button', class: 'pb-link', text: 'Back', onclick: function () { state.n -= 1; renderQuestion(); renderPrompt(null); qTitle.focus(); } }));
      if (q.multi) navEl.appendChild(el(doc, 'button', { type: 'button', class: 'pb-btn', text: 'Next', onclick: function () { advance(q); } }));
      navEl.appendChild(el(doc, 'button', { type: 'button', class: 'pb-link', text: 'Skip', onclick: function () { advance(q); } }));
      navEl.appendChild(el(doc, 'button', { type: 'button', class: 'pb-link', text: 'Start over', onclick: function () { restart(); } }));
      state.pending = q;
    }

    function task_unsureLabel(t) { return t && t.media ? 'Not sure, you choose' : 'Not sure, AI decides'; }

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
      var name = state.target ? state.target.name : 'Gemini';
      var extra = state.task && state.task.id === 'photoedit' ? ' Attach your photo first.' : '';
      announce(ok ? 'Copied. In ' + name + ', paste it (Ctrl+V or Cmd+V) and press Enter.' + extra : name + ' is opening. Select the prompt above and copy it, then paste it into ' + name + '.');
    });
    $('pb-copy').addEventListener('click', function () {
      announce(copyText(doc, win, state.text || '') ? 'Copied to your clipboard.' : 'Select the prompt above and copy it.');
    });
    ['pb-claude', 'pb-chatgpt'].forEach(function (id) { $(id).addEventListener('click', function () { copyText(doc, win, state.text || ''); }); });
    $('pb-gemini').href = GEMINI_URL;

    // Start from an idea (a tapped bubble): pick its task and, when the idea is
    // one of the task's topic choices, answer that first question with it.
    // A tapped bubble can also carry its own wording for that first answer
    // (the "AI idea" bubbles beside ads do), so the visitor never has to type.
    function startIdea(taskId, optIndex, text) {
      var t = null;
      lib.tasks.forEach(function (x) { if (x.id === taskId) t = x; });
      if (!t) return false;
      pickTask(t);
      var q = questionAt(t, lib, 0);
      if (q && q.fill && typeof optIndex === 'number' && q.options && q.options[optIndex]) {
        setAnswer(q, { pick: [optIndex] });
        advance(q);
        announce('Started from the idea: ' + q.options[optIndex].l + '.');
      } else if (q && q.fill && text) {
        setAnswer(q, { text: clean(text) });
        advance(q);
        announce('Started from the idea: ' + clean(text) + '.');
      }
      return true;
    }

    // Start from an AI tool (a tapped float at the surface). A media tool
    // starts its task with that tool already chosen; a chat app (Claude,
    // ChatGPT, Gemini) becomes where every prompt opens, and the builder asks
    // what to have it do.
    function startTool(taskId, toolName) {
      var name = clean(toolName || '');
      if (!taskId) {
        if (['Claude', 'ChatGPT', 'Gemini'].indexOf(name) < 0) return false;
        state.prefer = name === 'Gemini' ? 'Gemini' : name;
        restart(true);
        announce('Your prompts will open in ' + name + '.');
        return true;
      }
      var t = null;
      lib.tasks.forEach(function (x) { if (x.id === taskId) t = x; });
      if (!t) return false;
      var apps = t.apps || [], low = name.toLowerCase(), idx = -1;
      apps.forEach(function (a, i) { if (idx < 0 && low && (a.name.toLowerCase() === low || a.label.toLowerCase().indexOf(low) >= 0)) idx = i; });
      pickTask(t);
      var tq = (t.questions || []).filter(function (q) { return q.tool; })[0];
      if (tq && idx >= 0) {
        setAnswer(tq, { pick: [idx] });
        renderPrompt('goal');
        announce('Prompt started for ' + apps[idx].label + '.');
      }
      return true;
    }

    renderTaskPicker();
    return { state: state, pickTask: pickTask, restart: restart, startIdea: startIdea, startTool: startTool };
  }

  return {
    questionsFor: questionsFor, questionAt: questionAt, answerText: answerText,
    buildSections: buildSections, sectionsToText: sectionsToText, buildPrompt: buildPrompt,
    wordCount: wordCount, aiLinks: aiLinks, moreAt: moreAt, mount: mount, GEMINI_URL: GEMINI_URL,
    appFor: appFor, openTarget: openTarget
  };
});
