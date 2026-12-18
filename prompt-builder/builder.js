/*
 * SchafferAI Prompt Builder: turns multiple-choice answers into a full prompt.
 * Runs entirely in the browser. Nothing is sent anywhere; no tracking, no storage.
 * The pure functions at the top are exported for node tests.
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    root.PromptBuilder = api;
    if (typeof document !== 'undefined') {
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { api.mount(document, root.PROMPT_LIBRARY); });
      else api.mount(document, root.PROMPT_LIBRARY);
    }
  }
})(typeof window !== 'undefined' ? window : this, function () {
  'use strict';

  var UNSURE = 'unsure';

  var START_TEXT = {
    'questions-first': 'Before you start, ask me any remaining questions you need to do this well. Ask one at a time, give me answer choices where you can, and wait for my reply before moving on.',
    'draft-first': 'Give me a quick first draft based on what I have told you, then ask me the three questions that would improve it most.',
    'options-first': 'Start by showing me two or three clearly different directions in a few lines each. Let me pick one before you go into detail.'
  };

  function optText(opt) { return opt.t || opt.l; }

  /* Every question in order: the task's own questions, then "how to begin". */
  function questionsFor(task, library) {
    return task.questions.concat([library.startQuestion]);
  }

  /* Normalise one stored answer to { known: [texts], unsure: bool } */
  function readAnswer(question, value) {
    var out = { known: [], unsure: false, answered: false };
    if (value === undefined || value === null) return out;
    var list = Array.isArray(value) ? value : [value];
    if (!list.length) return out;
    out.answered = true;
    list.forEach(function (v) {
      if (v === UNSURE) out.unsure = true;
      else if (question.options[v]) out.known.push(optText(question.options[v]));
    });
    return out;
  }

  function joinList(items) {
    if (items.length <= 1) return items.join('');
    if (items.length === 2) return items[0] + ' and ' + items[1];
    return items.slice(0, -1).join(', ') + ' and ' + items[items.length - 1];
  }

  function upperFirst(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  function lowerFirst(s) { return s ? s.charAt(0).toLowerCase() + s.slice(1) : s; }

  /*
   * Build the prompt as sections. Each section: { key, heading, lines, why }.
   * answers: { [questionId]: optionIndex | 'unsure' | [indexes...] }
   * extra: free text the visitor typed (optional)
   */
  function buildSections(task, library, answers, extra) {
    answers = answers || {};
    var sections = [];
    sections.push({ key: 'role', heading: '', lines: ['You are ' + task.role + '.'],
      why: 'Naming an expert role sets the depth and vocabulary of the answer.' });
    sections.push({ key: 'goal', heading: 'My goal', lines: [task.goal],
      why: 'A plain statement of the goal keeps every later step pointed at it.' });

    var known = [], unsure = [], whyKnown = [];
    task.questions.forEach(function (q) {
      var a = readAnswer(q, answers[q.id]);
      if (a.known.length) {
        known.push(q.label + ': ' + upperFirst(joinList(a.known.map(function (t, i) { return i ? lowerFirst(t) : t; }))) + (/[.!?]$/.test(a.known[a.known.length - 1]) ? '' : '.'));
        whyKnown.push(q.why);
      }
      if (a.unsure) unsure.push(q.label);
    });
    if (known.length) sections.push({ key: 'known', heading: "What I've decided", lines: known,
      why: 'Each answer replaces a guess the AI would otherwise make for you.' });
    if (unsure.length) sections.push({ key: 'unsure', heading: "What I'm not sure about yet",
      lines: ['For each of these, recommend an option for my situation and say why in a sentence:'].concat(unsure.map(function (u) { return '- ' + u; })),
      why: '"Not sure" is useful information. It asks the AI to advise you instead of silently choosing.' });

    var start = readAnswer(library.startQuestion, answers[library.startQuestion.id]);
    var startKey = start.answered && !start.unsure ? library.startQuestion.options[answers[library.startQuestion.id]].t : 'questions-first';
    var how = [START_TEXT[startKey] || START_TEXT['questions-first'],
      'If anything I have said conflicts, is unrealistic or is missing, tell me plainly instead of guessing.',
      'Keep your language plain and tell me when you are unsure of a fact.'];
    sections.push({ key: 'how', heading: 'How to work with me', lines: how.map(function (l) { return '- ' + l; }),
      why: 'Telling the AI how to proceed stops it from rushing to a long answer built on guesses.' });

    sections.push({ key: 'avoid', heading: 'Avoid these common mistakes', lines: task.pitfalls.map(function (p) { return '- ' + p; }),
      why: 'These are the ways AI usually gets this task wrong. Naming them up front prevents most of them.' });
    sections.push({ key: 'deliver', heading: 'What to give me', lines: [task.deliverable],
      why: 'A defined output means you get something usable instead of a wall of text.' });

    var note = (extra || '').trim();
    if (note) sections.push({ key: 'extra', heading: 'Anything else you should know', lines: [note],
      why: 'Your own words fill whatever the multiple choice could not.' });
    return sections;
  }

  function sectionsToText(sections) {
    return sections.map(function (s) {
      return (s.heading ? s.heading + ':\n' : '') + s.lines.join('\n');
    }).join('\n\n');
  }

  function buildPrompt(task, library, answers, extra) {
    return sectionsToText(buildSections(task, library, answers, extra));
  }

  function wordCount(text) { var m = String(text).match(/\S+/g); return m ? m.length : 0; }

  /* Links that open an AI with the prompt, where the AI supports it. */
  var MAX_URL_PROMPT = 6000;
  function aiLinks(prompt) {
    var enc = encodeURIComponent(prompt);
    var fits = enc.length <= MAX_URL_PROMPT;
    return [
      { id: 'claude', name: 'Claude', url: fits ? 'https://claude.ai/new?q=' + enc : 'https://claude.ai/new', prefilled: fits },
      { id: 'chatgpt', name: 'ChatGPT', url: fits ? 'https://chatgpt.com/?q=' + enc : 'https://chatgpt.com/', prefilled: fits },
      { id: 'gemini', name: 'Gemini', url: 'https://gemini.google.com/app', prefilled: false }
    ];
  }

  /* ---------------- Browser UI ---------------- */

  function el(doc, tag, attrs, children) {
    var n = doc.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === 'text') n.textContent = attrs[k];
      else if (k === 'class') n.className = attrs[k];
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), attrs[k]);
      else n.setAttribute(k, attrs[k]);
    });
    (children || []).forEach(function (c) { if (c) n.appendChild(c); });
    return n;
  }

  function mount(doc, library) {
    var app = doc.getElementById('pb-app');
    if (!app || !library) return;
    var state = { task: null, step: 0, answers: {}, extra: '', showWhy: false, lastLen: 0 };
    var picker = doc.getElementById('pb-picker');
    var flow = doc.getElementById('pb-flow');
    var qBox = doc.getElementById('pb-question');
    var preview = doc.getElementById('pb-preview');
    var meter = doc.getElementById('pb-meter');
    var status = doc.getElementById('pb-status');
    var whyToggle = doc.getElementById('pb-why-toggle');

    function announce(msg) { if (status) { status.textContent = ''; setTimeout(function () { status.textContent = msg; }, 30); } }

    var grid = doc.getElementById('pb-task-grid') || picker;
    var log = doc.getElementById('pb-log');

    function renderPicker() {
      grid.innerHTML = '';
      library.tasks.forEach(function (t) {
        grid.appendChild(el(doc, 'button', { type: 'button', class: 'pb-task', 'data-task': t.id, onclick: function () { start(t.id); } }, [
          el(doc, 'span', { class: 'pb-task-title', text: t.title }),
          el(doc, 'span', { class: 'pb-task-naive', text: 'Instead of "' + t.naive + '"' }),
          el(doc, 'span', { class: 'pb-task-blurb', text: t.blurb })
        ]));
      });
    }

    function start(id) {
      state.task = library.tasks.filter(function (t) { return t.id === id; })[0];
      state.step = 0; state.answers = {}; state.extra = ''; state.lastLen = 0; state.secText = null;
      picker.hidden = true; flow.hidden = false;
      doc.getElementById('pb-task-name').textContent = state.task.title;
      render();
      var h = qBox.querySelector('h3'); if (h) h.focus();
    }

    function reset() {
      state.task = null; flow.hidden = true; picker.hidden = false;
      var first = picker.querySelector('button'); if (first) first.focus();
    }

    function currentQuestions() { return questionsFor(state.task, library); }

    function choose(q, value) {
      if (q.multi) {
        var cur = Array.isArray(state.answers[q.id]) ? state.answers[q.id].slice() : [];
        if (value === UNSURE) cur = cur.indexOf(UNSURE) >= 0 ? [] : [UNSURE];
        else {
          cur = cur.filter(function (v) { return v !== UNSURE; });
          var i = cur.indexOf(value);
          if (i >= 0) cur.splice(i, 1); else cur.push(value);
        }
        state.answers[q.id] = cur;
        render();
      } else {
        state.answers[q.id] = value;
        state.step += 1;
        render();
        var h = qBox.querySelector('h3'); if (h) h.focus();
      }
    }

    function answerLabel(q, v) {
      if (v === undefined || (Array.isArray(v) && !v.length)) return 'Skipped';
      var one = function (x) { return x === UNSURE ? "I'm not sure" : (q.options[x] ? q.options[x].l : ''); };
      return Array.isArray(v) ? v.map(one).join(', ') : one(v);
    }

    // The chat history: each earlier question and the answer given. Tap an answer to change it.
    function renderLog(qs) {
      if (!log) return;
      log.innerHTML = '';
      qs.slice(0, Math.min(state.step, qs.length)).forEach(function (q, i) {
        log.appendChild(el(doc, 'p', { class: 'pb-bubble pb-bot', text: q.q }));
        log.appendChild(el(doc, 'button', {
          type: 'button', class: 'pb-bubble pb-you pb-log-edit', title: 'Change this answer',
          'aria-label': 'Change your answer to: ' + q.q,
          onclick: function () { state.step = i; render(); var h = qBox.querySelector('h3'); if (h) h.focus(); },
          text: answerLabel(q, state.answers[q.id])
        }));
      });
      if (state.step > qs.length && state.extra.trim()) {
        log.appendChild(el(doc, 'p', { class: 'pb-bubble pb-bot', text: 'Anything else the AI should know?' }));
        log.appendChild(el(doc, 'p', { class: 'pb-bubble pb-you', text: state.extra.trim() }));
      }
      log.scrollTop = log.scrollHeight;
    }

    function bot(node) { return el(doc, 'div', { class: 'pb-bubble pb-bot' }, [node]); }

    function renderQuestion() {
      var qs = currentQuestions();
      renderLog(qs);
      var total = qs.length + 1; // + final "anything else" step
      qBox.innerHTML = '';
      var bar = doc.getElementById('pb-progress');
      bar.style.width = Math.round(Math.min(state.step, total) / total * 100) + '%';
      doc.getElementById('pb-step').textContent = state.step < total ? 'Question ' + (state.step + 1) + ' of ' + total : 'Done';

      if (state.step < qs.length) {
        var q = qs[state.step];
        var selected = state.answers[q.id];
        var isSel = function (v) { return Array.isArray(selected) ? selected.indexOf(v) >= 0 : selected === v; };
        var opts = q.options.map(function (o, i) { return { label: o.l, value: i }; });
        if (q.id !== library.startQuestion.id) opts.push({ label: "I'm not sure", value: UNSURE, unsure: true });
        qBox.appendChild(bot(el(doc, 'h3', { tabindex: '-1', text: q.q })));
        if (q.multi) qBox.appendChild(el(doc, 'p', { class: 'pb-hint', text: 'Pick all that apply, then press Next.' }));
        var list = el(doc, 'div', { class: 'pb-options', role: q.multi ? 'group' : 'radiogroup', 'aria-label': q.q });
        opts.forEach(function (o) {
          list.appendChild(el(doc, 'button', {
            type: 'button', class: 'pb-option' + (o.unsure ? ' pb-unsure' : '') + (isSel(o.value) ? ' is-selected' : ''),
            'aria-pressed': isSel(o.value) ? 'true' : 'false',
            onclick: function () { choose(q, o.value); }, text: o.label
          }));
        });
        qBox.appendChild(list);
        qBox.appendChild(el(doc, 'p', { class: 'pb-why', text: 'Why we ask: ' + q.why }));
        var nav = el(doc, 'div', { class: 'pb-nav' });
        if (state.step > 0) nav.appendChild(el(doc, 'button', { type: 'button', class: 'pb-btn pb-btn-quiet', text: 'Back', onclick: function () { state.step -= 1; render(); } }));
        if (q.multi) nav.appendChild(el(doc, 'button', { type: 'button', class: 'pb-btn', text: 'Next', onclick: function () { state.step += 1; render(); var h = qBox.querySelector('h3'); if (h) h.focus(); } }));
        else nav.appendChild(el(doc, 'button', { type: 'button', class: 'pb-btn pb-btn-quiet', text: 'Skip', onclick: function () { state.step += 1; render(); } }));
        qBox.appendChild(nav);
      } else if (state.step === qs.length) {
        qBox.appendChild(bot(el(doc, 'h3', { tabindex: '-1', text: 'Anything else the AI should know?' })));
        qBox.appendChild(el(doc, 'p', { class: 'pb-hint', text: 'Optional. A deadline, a name, an example you like, or anything the choices missed. It stays on your device.' }));
        var ta = el(doc, 'textarea', { id: 'pb-extra', rows: '4', 'aria-label': 'Anything else the AI should know' });
        ta.value = state.extra;
        ta.addEventListener('input', function () { state.extra = ta.value; renderPreview(); });
        qBox.appendChild(ta);
        var nav2 = el(doc, 'div', { class: 'pb-nav' });
        nav2.appendChild(el(doc, 'button', { type: 'button', class: 'pb-btn pb-btn-quiet', text: 'Back', onclick: function () { state.step -= 1; render(); } }));
        nav2.appendChild(el(doc, 'button', { type: 'button', class: 'pb-btn', text: 'Finish', onclick: function () { state.step += 1; render(); var b = doc.getElementById('pb-copy'); if (b) b.focus(); } }));
        qBox.appendChild(nav2);
      } else {
        qBox.appendChild(bot(el(doc, 'h3', { tabindex: '-1', text: 'Your prompt is ready' })));
        qBox.appendChild(el(doc, 'p', { class: 'pb-hint', text: 'Copy it from the box above, or open an AI with it. Paste any text in [brackets] before you send.' }));
        var nav3 = el(doc, 'div', { class: 'pb-nav' });
        nav3.appendChild(el(doc, 'button', { type: 'button', class: 'pb-btn pb-btn-quiet', text: 'Change answers', onclick: function () { state.step = 0; render(); } }));
        qBox.appendChild(nav3);
      }
    }

    function renderPreview() {
      var sections = buildSections(state.task, library, state.answers, state.extra);
      var text = sectionsToText(sections);
      preview.innerHTML = '';
      sections.forEach(function (s) {
        var block = el(doc, 'div', { class: 'pb-sec pb-sec-' + s.key });
        if (s.heading) block.appendChild(el(doc, 'p', { class: 'pb-sec-h', text: s.heading + ':' }));
        s.lines.forEach(function (line) { block.appendChild(el(doc, 'p', { class: 'pb-line', text: line })); });
        if (state.showWhy) block.appendChild(el(doc, 'p', { class: 'pb-sec-why', text: 'Why it is here: ' + s.why }));
        preview.appendChild(block);
      });
      var words = wordCount(text);
      meter.textContent = words + ' words, ' + sections.length + ' parts. Your first idea was ' + wordCount(state.task.naive) + ' words.';
      if (text.length > state.lastLen && state.lastLen) { preview.classList.remove('pb-grew'); void preview.offsetWidth; preview.classList.add('pb-grew'); }
      state.lastLen = text.length;
      // Keep the part that just changed in view inside the prompt box.
      var prev = state.secText || {}, changed = null, now = {};
      sections.forEach(function (s) { now[s.key] = s.lines.join('\n'); if (!changed && prev[s.key] !== now[s.key] && state.secText) changed = s.key; });
      state.secText = now;
      var target = changed && preview.querySelector('.pb-sec-' + changed);
      if (target) preview.scrollTop = Math.max(0, target.offsetTop - preview.offsetTop + target.offsetHeight - preview.clientHeight + 12);
      var links = aiLinks(text);
      links.forEach(function (l) { var a = doc.getElementById('pb-open-' + l.id); if (a) { a.href = l.url; a.dataset.prefilled = l.prefilled ? '1' : '0'; } });
      return text;
    }

    function render() { renderQuestion(); renderPreview(); }

    function copyText(text) {
      if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text);
      return new Promise(function (resolve, reject) {
        var t = doc.createElement('textarea'); t.value = text; t.setAttribute('readonly', ''); t.style.position = 'fixed'; t.style.opacity = '0';
        doc.body.appendChild(t); t.select();
        try { doc.execCommand('copy') ? resolve() : reject(new Error('copy failed')); } catch (e) { reject(e); }
        doc.body.removeChild(t);
      });
    }

    doc.getElementById('pb-copy').addEventListener('click', function () {
      var text = buildPrompt(state.task, library, state.answers, state.extra);
      copyText(text).then(function () { announce('Copied. Paste it into any AI chat.'); }, function () { announce('Copy did not work here. Select the prompt text and copy it yourself.'); });
    });
    ['claude', 'chatgpt', 'gemini'].forEach(function (id) {
      var a = doc.getElementById('pb-open-' + id);
      if (!a) return;
      a.addEventListener('click', function () {
        var text = buildPrompt(state.task, library, state.answers, state.extra);
        copyText(text).catch(function () {});
        announce(a.dataset.prefilled === '1' ? 'Opening with your prompt. It is also copied, in case you need to paste it.' : 'Your prompt is copied. Paste it into the new chat.');
      });
    });
    whyToggle.addEventListener('change', function () { state.showWhy = whyToggle.checked; renderPreview(); });
    doc.getElementById('pb-restart').addEventListener('click', reset);

    renderPicker();
    app.classList.add('is-ready');
  }

  return { UNSURE: UNSURE, questionsFor: questionsFor, buildSections: buildSections, buildPrompt: buildPrompt, sectionsToText: sectionsToText, wordCount: wordCount, aiLinks: aiLinks, mount: mount };
});
