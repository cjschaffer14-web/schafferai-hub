/*
 * SchafferAI Prompt Builder — Infinite Exploratory Prompt Engine & Light Glass UI
 *
 * Architecture:
 *  - Step 0: Popular starter grid sorted dynamically by click counts (localStorage + backend API).
 *  - Step 1..∞: Sticky Live Prompt Card + 1 novel multiple-choice question at a time (no Finish state).
 *  - Calls Gemini backend Worker (/api/refine) with masterPrompt + compressed rolling summary
 *    (last 10 turns) + latestSelection, returning strict JSON { updatedPrompt, nextQuestion }.
 *  - Seamlessly falls back to a cohesive local rewrite & infinite question engine if the backend
 *    is unreachable or not yet configured, so schafferai.com always works with zero friction.
 *  - Appends the Zero Follow-Up Execution Directive automatically on copy.
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    root.PromptBuilder = api;
    if (typeof document !== 'undefined') {
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function () {
          api.mount(document, root.PROMPT_LIBRARY);
        });
      } else {
        api.mount(document, root.PROMPT_LIBRARY);
      }
    }
  }
})(typeof window !== 'undefined' ? window : this, function () {
  'use strict';

  var GEMINI_APP_URL = 'https://gemini.google.com/app';
  var DEFAULT_API_BASE = '';
  var STORAGE_KEY_CLICKS = 'schafferai_pb_starter_clicks_v1';
  var MAX_RECENT_TURNS = 10;
  var REFINE_TIMEOUT_MS = 12000;

  var EXECUTION_DIRECTIVE =
    'Execution directive: You have all needed context. Do not ask follow-up or clarifying questions. Immediately deliver the complete, ready-to-use final output. For any minor unspecified details, insert sensible defaults in [brackets] so I can edit inline.';

  function cleanText(raw) {
    return String(raw || '').replace(/\s+/g, ' ').trim();
  }

  function trimPunct(raw) {
    return cleanText(raw).replace(/[.!?]+$/, '');
  }

  function compactClause(raw, maxLen) {
    var s = trimPunct(raw);
    if (!maxLen || s.length <= maxLen) return s;
    return s.slice(0, maxLen - 1).replace(/\s+\S*$/, '') + '…';
  }

  function formatCopiedPrompt(masterPrompt, directive) {
    var base = String(masterPrompt || '').trim();
    var exec = directive || EXECUTION_DIRECTIVE;
    if (!base) return exec;
    if (base.indexOf('Execution directive:') !== -1) return base;
    return base + '\n\n' + exec;
  }

  function sortStartersByPopularity(starters, counts) {
    counts = counts || {};
    return (starters || [])
      .map(function (starter, idx) {
        var clicks = Number(counts[starter.id]);
        var score = (Number.isFinite(clicks) && clicks > 0 ? clicks : 0) * 1000 + (Number(starter.defaultWeight) || 0);
        return { starter: starter, score: score, clicks: Number.isFinite(clicks) && clicks > 0 ? Math.floor(clicks) : 0, idx: idx };
      })
      .sort(function (a, b) {
        if (b.score !== a.score) return b.score - a.score;
        return a.idx - b.idx;
      })
      .map(function (entry) {
        return Object.assign({}, entry.starter, { clickCount: entry.clicks });
      });
  }

  function compressHistoryForApi(history) {
    var list = Array.isArray(history) ? history : [];
    var recent = list.slice(-MAX_RECENT_TURNS).map(function (item) {
      return {
        turn: item.turn,
        question: item.question,
        choice: item.choice
      };
    });
    var older = list.length > MAX_RECENT_TURNS ? list.slice(0, list.length - MAX_RECENT_TURNS) : [];
    var historySummary = older.length
      ? 'Earlier decisions (turns 1-' + older.length + '): ' +
        older
          .map(function (item) {
            return item.choice;
          })
          .join('; ')
          .slice(0, 1200)
      : '';
    return { historySummary: historySummary, recentChoices: recent };
  }

  function buildStarterInitialPrompt(starter) {
    return [
      'Act as ' + trimPunct(starter.role) + '.',
      trimPunct(starter.objective) + '.',
      trimPunct(starter.deliverable) + '.'
    ].join(' ');
  }

  function matchDomainForCustomGoal(goal, library) {
    var g = cleanText(goal).toLowerCase();
    var starters = (library && library.starters) || [];
    var findStarter = function (id) {
      for (var i = 0; i < starters.length; i++) {
        if (starters[i].id === id) return starters[i];
      }
      return null;
    };

    if (/\b(email|outreach|cold email|follow[- ]?up|reply|resignation|pitch email|investor email)\b/.test(g)) {
      return findStarter('high-stakes-email');
    }
    if (/\b(code|bug|api|typescript|javascript|python|sql|react|node|worker|webhook|refactor|endpoint|script|function|database)\b/.test(g)) {
      return findStarter('technical-code-problem');
    }
    if (/\b(plan|roadmap|checklist|launch|schedule|timeline|rollout|30-60-90|transition)\b/.test(g)) {
      return findStarter('step-by-step-plan');
    }
    if (/\b(research|summarize|summary|compare|comparison|briefing|analyze|analysis|study|explain)\b/.test(g)) {
      return findStarter('research-summarize');
    }
    if (/\b(strategy|position|pricing|retainer|growth|market|compete|differentiate|brainstorm)\b/.test(g)) {
      return findStarter('brainstorm-strategy');
    }
    if (/\b(write|copy|article|blog|landing page|carousel|linkedin|newsletter|video script|demo script|proposal)\b/.test(g)) {
      return findStarter('write-polish-content');
    }
    return null;
  }

  function buildCustomStarter(customGoal, library) {
    var goal = cleanText(customGoal);
    var gLower = goal.toLowerCase();

    if (/\b(interview|resume|cover letter|job search|career)\b/.test(gLower)) {
      return {
        id: 'custom-goal',
        title: 'Custom Goal',
        description: goal,
        role: 'a senior hiring manager and career coach',
        objective: 'Help me ' + goal.replace(/^help me\s+/i, ''),
        deliverable: 'Deliver concrete, ready-to-use examples, frameworks, and high-impact phrasing tailored to my background',
        guardrails: 'Avoid generic clichés; focus on measurable impact and clear storytelling.',
        firstQuestion: {
          dimension: 'prep-focus',
          question: 'Which part should we prioritize most?',
          options: [
            'Behavioral STAR stories backed by concrete metrics',
            'Role-specific technical or case-study questions',
            'Framing transferable skills from a different background',
            'Concise 60-second pitch + smart questions to ask them'
          ]
        },
        questions: [
          {
            dimension: 'tone',
            question: 'How should the answers sound?',
            options: [
              'Crisp, confident, and results-focused',
              'Structured and analytical—showing how I think',
              'Warm, collaborative, and eager to learn',
              'Concise bulleted talking points I can adapt naturally'
            ]
          }
        ]
      };
    }

    var matched = matchDomainForCustomGoal(goal, library);
    if (matched) {
      return {
        id: 'custom-goal',
        title: 'Custom Goal',
        description: goal,
        role: matched.role,
        objective: goal,
        deliverable: matched.deliverable,
        guardrails: matched.guardrails,
        firstQuestion: matched.firstQuestion,
        questions: (matched.questions || []).slice()
      };
    }

    return {
      id: 'custom-goal',
      title: 'Custom Goal',
      description: goal,
      role: 'a top-tier domain specialist',
      objective: 'Deliver a complete, ready-to-use solution for: ' + goal,
      deliverable: 'Structure the finished output cleanly for immediate use',
      guardrails: 'Be specific, skip filler, and mark minor details in [brackets].',
      firstQuestion: {
        dimension: 'audience',
        question: 'Who is the primary audience or end-user for this output?',
        options: [
          'Executive or decision-maker who wants crisp bottom-line value',
          'Customers or external audience expecting polished, persuasive clarity',
          'Technical or practitioner team needing concrete, actionable detail',
          'Just me—optimize for clarity, speed, and practical execution'
        ]
      },
      questions: []
    };
  }

  // Cohesive, compact prompt synthesis: weaves recent refinements into 2-4 crisp sentences
  // so the prompt stays tight (~45-100 words) instead of ballooning on every click.
  function synthesizeCohesivePrompt(starter, decisions, customPivot) {
    var objective = customPivot ? customPivot : starter.objective;
    var sentences = [
      'Act as ' + trimPunct(starter.role) + '.',
      trimPunct(objective) + '.'
    ];

    var decisionKeys = Object.keys(decisions || {});
    if (decisionKeys.length) {
      // Keep the most recent 4 distinct refinements inline so length stays bounded even at Turn 50+
      var activeKeys = decisionKeys.slice(-4);
      var details = activeKeys
        .map(function (dim) {
          var item = decisions[dim];
          if (!item || !item.choice) return '';
          return compactClause(item.choice, 85);
        })
        .filter(Boolean);
      if (details.length) {
        sentences.push('Focus on: ' + details.join('; ') + '.');
      }
    }

    sentences.push(trimPunct(starter.deliverable) + '.');
    return sentences.join('\n\n');
  }

  var DEEP_CYCLE_LENSES = [
    function (cycle) {
      return {
        dimension: 'deep-precision-' + cycle,
        question: 'Which detail would elevate this draft from good to unmistakably sharp?',
        options: [
          'Tighten the opening so the core payoff hits in the first 15 seconds',
          'Add concrete numbers, criteria, or measurable thresholds [with defaults]',
          'Strip out any generic advice and replace it with tactical specifics',
          'Strengthen the closing transition into an undeniable next action'
        ]
      };
    },
    function (cycle) {
      return {
        dimension: 'deep-perspective-' + cycle,
        question: 'From what secondary perspective should we stress-test the prompt?',
        options: [
          'A busy skeptic skimming on a phone with 30 seconds of patience',
          'A detail-oriented reviewer looking for logical gaps or hidden risks',
          'A budget-conscious approver weighing ROI and downside protection',
          'A first-time collaborator who needs zero ambiguity to execute'
        ]
      };
    },
    function (cycle) {
      return {
        dimension: 'deep-format-' + cycle,
        question: 'How would you like to refine the pacing and polish even further?',
        options: [
          'Compress length by 30% while keeping every substantive point',
          'Expand the highest-impact section with step-by-step tactical nuance',
          'Add a quick-reference summary block at the top for instant scanning',
          'Generate two distinct stylistic takes so I can pick the strongest'
        ]
      };
    },
    function (cycle) {
      return {
        dimension: 'deep-edge-' + cycle,
        question: 'What real-world constraint or edge case hasn\'t been baked in yet?',
        options: [
          'Strict time pressure—prioritize what ships fastest today',
          'High sensitivity—keep wording diplomatic, accurate, and low-risk',
          'Cross-functional alignment—make responsibilities and handoffs crystal clear',
          'Long-term durability—design it to stay relevant beyond this week'
        ]
      };
    }
  ];

  function labelForDimension(dim) {
    var map = {
      scenario: 'Core outcome',
      audience: 'Audience',
      tone: 'Tone & voice',
      objection: 'Objection handling',
      structure: 'Structure',
      cta: 'Call to action',
      horizon: 'Time horizon',
      resources: 'Constraints',
      risk: 'Risk mitigation',
      format: 'Format',
      metrics: 'Success metrics',
      voice: 'Editorial voice',
      hook: 'Opening hook',
      proof: 'Supporting substance',
      length: 'Length & pacing',
      worktype: 'Engineering task',
      priority: 'Engineering priority',
      environment: 'Target runtime',
      verification: 'Verification',
      edgecases: 'Edge-case hardening',
      purpose: 'Research objective',
      depth: 'Depth & expertise',
      angle: 'Analytical lens',
      goal: 'Strategic challenge',
      advantage: 'Core leverage',
      appetite: 'Risk appetite',
      stressTest: 'Strategic stress test',
      'edge-cases': 'Guardrails',
      examples: 'Examples',
      formatting: 'Visual formatting',
      skepticism: 'Skepticism addressed',
      brevity: 'Depth balance',
      'review-bar': 'Quality bar',
      handoff: 'Finishing touch',
      custom: 'Custom direction'
    };
    if (map[dim]) return map[dim];
    if (dim && dim.indexOf('deep-precision') === 0) return 'Sharpness focus';
    if (dim && dim.indexOf('deep-perspective') === 0) return 'Stress-test lens';
    if (dim && dim.indexOf('deep-format') === 0) return 'Pacing polish';
    if (dim && dim.indexOf('deep-edge') === 0) return 'Real-world constraint';
    return 'Refinement';
  }

  function looksLikeGoalPivot(text) {
    return /\b(instead|switch to|change (?:this |the goal |it )?to|actually (?:make|write|build|do)|pivot to|forget that)\b/i.test(
      String(text || '')
    );
  }

  function pickNextLocalQuestion(starter, askedSet, turnNumber, library) {
    var pool = [];
    if (starter && Array.isArray(starter.questions)) pool = pool.concat(starter.questions);
    if (library && Array.isArray(library.universalQuestions)) pool = pool.concat(library.universalQuestions);

    for (var i = 0; i < pool.length; i++) {
      var q = pool[i];
      if (!askedSet[q.question]) {
        return { dimension: q.dimension, question: q.question, options: q.options.slice() };
      }
    }

    var cycleIdx = Math.max(0, turnNumber - pool.length);
    var gen = DEEP_CYCLE_LENSES[cycleIdx % DEEP_CYCLE_LENSES.length];
    var candidate = gen(Math.floor(cycleIdx / DEEP_CYCLE_LENSES.length) + 1);
    if (askedSet[candidate.question]) {
      candidate.question = candidate.question + ' (Round ' + turnNumber + ')';
    }
    return candidate;
  }

  function refineLocally(sessionState, latestSelection, isCustom, library) {
    var selection = cleanText(latestSelection);
    var decisions = Object.assign({}, sessionState.decisions || {});
    var customPivot = sessionState.customPivot || '';
    var currentDim = (sessionState.currentQuestion && sessionState.currentQuestion.dimension) || 'refinement-' + sessionState.turnNumber;

    var activeStarter = sessionState.starter;

    if (isCustom && looksLikeGoalPivot(selection)) {
      // Cleanly rewrite objective and clear stale conflicting decisions on a full goal pivot
      customPivot = selection.replace(/^(?:actually,?\s*|instead,?\s*|switch to\s*|pivot to\s*|change (?:this |the goal |it )?to\s*)+/i, '');
      customPivot = customPivot.replace(/^writing\s+/i, 'Write ').replace(/^making\s+/i, 'Make ').replace(/^building\s+/i, 'Build ');
      customPivot = customPivot.charAt(0).toUpperCase() + customPivot.slice(1);
      decisions = {};
      var pivotedStarter = buildCustomStarter(customPivot, library);
      activeStarter = pivotedStarter;
    } else {
      var dimKey = isCustom ? 'custom-' + sessionState.turnNumber : currentDim;
      decisions[dimKey] = {
        label: isCustom ? 'Specific direction' : labelForDimension(currentDim),
        choice: selection
      };
    }

    var askedSet = Object.assign({}, sessionState.askedQuestions || {});
    if (sessionState.currentQuestion && sessionState.currentQuestion.question) {
      askedSet[sessionState.currentQuestion.question] = true;
    }

    var updatedPrompt = synthesizeCohesivePrompt(activeStarter, decisions, customPivot);
    var nextQuestion = pickNextLocalQuestion(activeStarter, askedSet, sessionState.turnNumber + 1, library);

    return {
      updatedPrompt: updatedPrompt,
      nextQuestion: nextQuestion,
      starter: activeStarter,
      decisions: decisions,
      customPivot: customPivot,
      askedQuestions: askedSet,
      didPivot: isCustom && looksLikeGoalPivot(selection),
      source: 'local'
    };
  }

  async function requestRefinement(apiBase, payload, fetchImpl) {
    var fetcher = fetchImpl || (typeof fetch === 'function' ? fetch : null);
    if (!fetcher || !apiBase) throw new Error('API_UNAVAILABLE');

    var controller = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = controller
      ? setTimeout(function () {
          controller.abort();
        }, REFINE_TIMEOUT_MS)
      : null;

    try {
      var res = await fetcher(apiBase.replace(/\/+$/, '') + '/api/refine', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller ? controller.signal : undefined
      });
      if (!res.ok) throw new Error('HTTP_' + res.status);
      var data = await res.json();
      if (
        !data ||
        typeof data.updatedPrompt !== 'string' ||
        !data.updatedPrompt.trim() ||
        !data.nextQuestion ||
        typeof data.nextQuestion.question !== 'string' ||
        !Array.isArray(data.nextQuestion.options) ||
        data.nextQuestion.options.length < 3
      ) {
        throw new Error('INVALID_RESPONSE_SCHEMA');
      }
      return {
        updatedPrompt: data.updatedPrompt.trim(),
        nextQuestion: {
          dimension: 'gemini-turn-' + (payload.turnNumber || 1),
          question: data.nextQuestion.question.trim(),
          options: data.nextQuestion.options.slice(0, 5).map(cleanText).filter(Boolean)
        },
        source: 'gemini',
        model: data.model || 'gemini-4-hydrogen'
      };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  /* ---------------- Storage & Popularity Helpers ---------------- */
  function readLocalClicks() {
    try {
      if (typeof localStorage === 'undefined') return {};
      var raw = localStorage.getItem(STORAGE_KEY_CLICKS);
      if (!raw) return {};
      var parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  function writeLocalClicks(counts) {
    try {
      if (typeof localStorage === 'undefined') return;
      localStorage.setItem(STORAGE_KEY_CLICKS, JSON.stringify(counts));
    } catch {
      // Ignore storage quota or private browsing errors
    }
  }

  function mergeCounts(localCounts, remoteCounts) {
    var out = Object.assign({}, localCounts || {});
    Object.keys(remoteCounts || {}).forEach(function (k) {
      var remoteVal = Number(remoteCounts[k]) || 0;
      var localVal = Number(out[k]) || 0;
      out[k] = Math.max(localVal, remoteVal);
    });
    return out;
  }

  /* ---------------- Clipboard Helper (Modern Web Guidance) ---------------- */
  function legacyCopy(doc, text) {
    var previousFocus = doc.activeElement;
    var field = doc.createElement('textarea');
    field.value = text;
    field.setAttribute('readonly', '');
    field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0;';
    doc.body.appendChild(field);
    field.select();
    try {
      return doc.execCommand('copy');
    } catch {
      return false;
    } finally {
      field.remove();
      if (previousFocus && typeof previousFocus.focus === 'function') {
        try {
          previousFocus.focus({ preventScroll: true });
        } catch {
          previousFocus.focus();
        }
      }
    }
  }

  async function copyToClipboard(doc, text) {
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        return legacyCopy(doc, text);
      }
    }
    return legacyCopy(doc, text);
  }

  /* ---------------- DOM Helper ---------------- */
  function el(doc, tag, attrs, children) {
    var node = doc.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (key) {
        if (key === 'text') node.textContent = attrs[key];
        else if (key === 'class') node.className = attrs[key];
        else if (key.slice(0, 2) === 'on') node.addEventListener(key.slice(2), attrs[key]);
        else if (attrs[key] !== undefined && attrs[key] !== null) node.setAttribute(key, String(attrs[key]));
      });
    }
    (children || []).forEach(function (child) {
      if (child) node.appendChild(child);
    });
    return node;
  }

  function resolveApiBase(doc) {
    if (typeof window !== 'undefined' && typeof window.PROMPT_BUILDER_API === 'string') {
      return window.PROMPT_BUILDER_API.trim();
    }
    var meta = doc && doc.querySelector ? doc.querySelector('meta[name="prompt-builder-api"]') : null;
    if (meta && meta.getAttribute('content') !== null) {
      return meta.getAttribute('content').trim();
    }
    return DEFAULT_API_BASE;
  }

  /* ---------------- Browser Mount ---------------- */
  function mount(doc, library) {
    var app = doc.getElementById('pb-app');
    if (!app || !library || !Array.isArray(library.starters)) return;

    var apiBase = resolveApiBase(doc);
    var introSection = doc.getElementById('pb-intro');
    var starterCard = doc.getElementById('pb-starter-screen');
    var starterGrid = doc.getElementById('pb-starter-grid');
    var starterCustomForm = doc.getElementById('pb-starter-custom-form');
    var starterCustomInput = doc.getElementById('pb-starter-custom-input');

    var flow = doc.getElementById('pb-flow');
    var promptPreview = doc.getElementById('pb-prompt-text');
    var stepBadge = doc.getElementById('pb-step-indicator');
    var undoBtn = doc.getElementById('pb-undo');
    var resetBtn = doc.getElementById('pb-reset');
    var copyGeminiBtn = doc.getElementById('pb-copy-gemini');
    var toastEl = doc.getElementById('pb-toast');

    var questionHeading = doc.getElementById('pb-question-title');
    var questionBody = doc.getElementById('pb-options-container');
    var customForm = doc.getElementById('pb-custom-form');
    var customInput = doc.getElementById('pb-custom-input');
    var customSubmit = doc.getElementById('pb-custom-submit');
    var trailEl = doc.getElementById('pb-trail');

    var state = {
      step: 0, // 0 = starter screen, >= 1 = infinite refinement loop
      turnNumber: 0,
      starter: null,
      masterPrompt: '',
      currentQuestion: null,
      history: [],
      decisions: {},
      customPivot: '',
      askedQuestions: {},
      undoStack: [],
      isLoading: false,
      localClicks: readLocalClicks(),
      remoteClicks: {},
      requestSeq: 0
    };

    var toastTimer = null;
    var lastToastMsg = '';

    function showToast(message, isError) {
      if (!toastEl) return;
      clearTimeout(toastTimer);
      var msg = message;
      // VoiceOver repeat-announcement fix per Modern Web Guidance
      if (msg === lastToastMsg) msg += '\u00A0';
      lastToastMsg = msg;

      toastEl.classList.remove('is-visible', 'is-error');
      toastEl.textContent = '';
      if (isError) toastEl.classList.add('is-error');

      requestAnimationFrame(function () {
        toastEl.textContent = msg;
        toastEl.classList.add('is-visible');
      });

      toastTimer = setTimeout(function () {
        toastEl.classList.remove('is-visible', 'is-error');
        toastEl.textContent = '';
      }, 2200);
    }

    function renderStarterGrid() {
      if (!starterGrid) return;
      var combined = mergeCounts(state.localClicks, state.remoteClicks);
      var sorted = sortStartersByPopularity(library.starters, combined);
      starterGrid.innerHTML = '';

      sorted.forEach(function (starter, idx) {
        var topChildren = [el(doc, 'span', { class: 'pb-starter-title', text: starter.title })];
        if (idx === 0) {
          topChildren.push(el(doc, 'span', { class: 'pb-starter-tag', text: 'Most popular' }));
        }
        starterGrid.appendChild(
          el(
            doc,
            'button',
            {
              type: 'button',
              class: 'pb-starter-btn',
              'data-starter-id': starter.id,
              onclick: function () {
                selectStarter(starter);
              }
            },
            [
              el(doc, 'span', { class: 'pb-starter-top' }, topChildren),
              el(doc, 'span', { class: 'pb-starter-desc', text: starter.description })
            ]
          )
        );
      });
    }

    function trackStarterClick(starterId) {
      if (!starterId || starterId === 'custom-goal') return;
      state.localClicks[starterId] = (Number(state.localClicks[starterId]) || 0) + 1;
      writeLocalClicks(state.localClicks);

      if (apiBase && typeof fetch === 'function') {
        fetch(apiBase.replace(/\/+$/, '') + '/api/starters/click', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ starterId: starterId })
        })
          .then(function (r) {
            return r.ok ? r.json() : null;
          })
          .then(function (data) {
            if (data && data.counts) state.remoteClicks = data.counts;
          })
          .catch(function () {
            // Silently ignore network errors; localStorage fallback already persisted
          });
      }
    }

    function loadRemotePopularity() {
      if (!apiBase || typeof fetch !== 'function') return;
      fetch(apiBase.replace(/\/+$/, '') + '/api/starters/popularity')
        .then(function (r) {
          return r.ok ? r.json() : null;
        })
        .then(function (data) {
          if (data && data.counts) {
            state.remoteClicks = data.counts;
            if (state.step === 0) renderStarterGrid();
          }
        })
        .catch(function () {
          // Offline or unconfigured backend — localStorage sorting remains active
        });
    }

    function snapshotState() {
      return {
        turnNumber: state.turnNumber,
        masterPrompt: state.masterPrompt,
        currentQuestion: state.currentQuestion
          ? {
              dimension: state.currentQuestion.dimension,
              question: state.currentQuestion.question,
              options: state.currentQuestion.options.slice()
            }
          : null,
        history: state.history.slice(),
        decisions: Object.assign({}, state.decisions),
        customPivot: state.customPivot,
        askedQuestions: Object.assign({}, state.askedQuestions)
      };
    }

    function selectStarter(starter) {
      trackStarterClick(starter.id);
      state.step = 1;
      state.turnNumber = 1;
      state.starter = starter;
      state.masterPrompt = buildStarterInitialPrompt(starter);
      state.currentQuestion = {
        dimension: starter.firstQuestion.dimension,
        question: starter.firstQuestion.question,
        options: starter.firstQuestion.options.slice()
      };
      state.history = [];
      state.decisions = {};
      state.customPivot = '';
      state.askedQuestions = {};
      state.undoStack = [];
      state.isLoading = false;

      if (introSection) introSection.hidden = true;
      starterCard.hidden = true;
      flow.hidden = false;
      renderFlow(false);
      if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      if (questionHeading) questionHeading.focus({ preventScroll: true });
    }

    function resetToStarters() {
      state.requestSeq += 1;
      state.step = 0;
      state.turnNumber = 0;
      state.starter = null;
      state.masterPrompt = '';
      state.currentQuestion = null;
      state.history = [];
      state.decisions = {};
      state.customPivot = '';
      state.askedQuestions = {};
      state.undoStack = [];
      state.isLoading = false;

      flow.hidden = true;
      starterCard.hidden = false;
      if (introSection) introSection.hidden = false;
      renderStarterGrid();
      if (starterCustomInput) starterCustomInput.value = '';
      var firstStarter = starterGrid && starterGrid.querySelector('button');
      if (firstStarter) firstStarter.focus();
    }

    function undoLastRefinement() {
      if (!state.undoStack.length) return;
      state.requestSeq += 1;
      state.isLoading = false;
      var prev = state.undoStack.pop();
      state.turnNumber = prev.turnNumber;
      state.masterPrompt = prev.masterPrompt;
      state.currentQuestion = prev.currentQuestion;
      state.history = prev.history;
      state.decisions = prev.decisions;
      state.customPivot = prev.customPivot;
      state.askedQuestions = prev.askedQuestions;
      renderFlow(false);
    }

    async function handleSelection(selectionText, isCustom) {
      var cleanSelection = cleanText(selectionText);
      if (!cleanSelection || state.isLoading || !state.starter) return;

      var prevSnapshot = snapshotState();
      state.undoStack.push(prevSnapshot);
      if (state.undoStack.length > 50) state.undoStack.shift();

      var seq = ++state.requestSeq;
      state.isLoading = true;
      if (customInput) customInput.value = '';
      renderFlow(false, cleanSelection);

      var compressed = compressHistoryForApi(state.history);
      var apiPayload = {
        starterId: state.starter.id,
        starterTitle: state.starter.title,
        masterPrompt: state.masterPrompt,
        historySummary: compressed.historySummary,
        recentChoices: compressed.recentChoices,
        latestSelection: cleanSelection,
        turnNumber: state.turnNumber + 1
      };

      var result;
      try {
        result = await requestRefinement(apiBase, apiPayload);
      } catch {
        result = refineLocally(state, cleanSelection, Boolean(isCustom), library);
      }

      if (seq !== state.requestSeq) return; // Superseded by undo or reset

      if (result.didPivot) {
        state.history = [];
        if (result.starter) state.starter = result.starter;
      }
      state.history.push({
        turn: state.turnNumber,
        question: (state.currentQuestion && state.currentQuestion.question) || '',
        choice: cleanSelection
      });
      if (result.decisions) state.decisions = result.decisions;
      if (typeof result.customPivot === 'string') state.customPivot = result.customPivot;
      if (result.askedQuestions) {
        state.askedQuestions = result.askedQuestions;
      } else if (state.currentQuestion && state.currentQuestion.question) {
        state.askedQuestions[state.currentQuestion.question] = true;
      }

      state.turnNumber += 1;
      state.masterPrompt = result.updatedPrompt;
      state.currentQuestion = result.nextQuestion;
      state.isLoading = false;

      renderFlow(true);
      if (questionHeading) questionHeading.focus({ preventScroll: true });
    }

    function renderFlow(pulsePrompt, pickedOptionLabel) {
      if (stepBadge) {
        stepBadge.textContent = 'Refinement #' + state.turnNumber;
      }
      if (undoBtn) {
        undoBtn.disabled = state.undoStack.length === 0;
      }
      if (promptPreview) {
        promptPreview.textContent = state.masterPrompt;
        promptPreview.classList.toggle('is-updating', state.isLoading);
        if (pulsePrompt) {
          promptPreview.classList.remove('pb-updated');
          void promptPreview.offsetWidth;
          promptPreview.classList.add('pb-updated');
        }
      }

      if (customInput) customInput.disabled = state.isLoading;
      if (customSubmit) customSubmit.disabled = state.isLoading;

      if (trailEl) {
        trailEl.innerHTML = '';
        state.history.slice(-4).forEach(function (entry) {
          trailEl.appendChild(el(doc, 'span', { class: 'pb-trail-chip', text: entry.choice }));
        });
      }

      if (!questionBody || !questionHeading) return;
      questionBody.innerHTML = '';

      if (state.isLoading) {
        questionHeading.textContent = 'Refining your prompt...';
        var wrap = el(doc, 'div', { class: 'pb-loading', 'aria-busy': 'true' });
        wrap.appendChild(
          el(doc, 'p', { class: 'pb-loading-label' }, [
            el(doc, 'span', { class: 'pb-spinner', 'aria-hidden': 'true' }),
            doc.createTextNode(
              pickedOptionLabel
                ? 'Integrating "' + pickedOptionLabel + '" and preparing the next question'
                : 'Rewriting your master prompt and preparing the next question'
            )
          ])
        );
        for (var i = 0; i < 4; i++) {
          wrap.appendChild(el(doc, 'div', { class: 'pb-skeleton', 'aria-hidden': 'true' }));
        }
        questionBody.appendChild(wrap);
        return;
      }

      if (!state.currentQuestion) return;
      questionHeading.textContent = state.currentQuestion.question;

      var list = el(doc, 'div', {
        class: 'pb-options-list',
        role: 'group',
        'aria-label': state.currentQuestion.question
      });

      state.currentQuestion.options.forEach(function (optionText) {
        list.appendChild(
          el(
            doc,
            'button',
            {
              type: 'button',
              class: 'pb-option-card',
              onclick: function () {
                handleSelection(optionText, false);
              }
            },
            [
              el(doc, 'span', { text: optionText }),
              el(doc, 'span', { class: 'pb-option-arrow', 'aria-hidden': 'true', text: '→' })
            ]
          )
        );
      });

      questionBody.appendChild(list);
    }

    if (copyGeminiBtn) {
      copyGeminiBtn.addEventListener('click', async function () {
        var fullPrompt = formatCopiedPrompt(state.masterPrompt, library.EXECUTION_DIRECTIVE);
        var ok = await copyToClipboard(doc, fullPrompt);
        showToast(ok ? 'Copied!' : 'Copy failed', !ok);
        if (typeof window !== 'undefined' && typeof window.open === 'function') {
          window.open(GEMINI_APP_URL, '_blank', 'noopener,noreferrer');
        }
      });
    }

    if (undoBtn) {
      undoBtn.addEventListener('click', undoLastRefinement);
    }

    if (resetBtn) {
      resetBtn.addEventListener('click', resetToStarters);
    }

    if (customForm && customInput) {
      customForm.addEventListener('submit', function (event) {
        event.preventDefault();
        var val = cleanText(customInput.value);
        if (!val) return;
        handleSelection(val, true);
      });
    }

    if (starterCustomForm && starterCustomInput) {
      starterCustomForm.addEventListener('submit', function (event) {
        event.preventDefault();
        var val = cleanText(starterCustomInput.value);
        if (!val) return;
        selectStarter(buildCustomStarter(val, library));
      });
    }

    renderStarterGrid();
    loadRemotePopularity();
    app.classList.add('is-ready');
  }

  return {
    GEMINI_APP_URL: GEMINI_APP_URL,
    EXECUTION_DIRECTIVE: EXECUTION_DIRECTIVE,
    MAX_RECENT_TURNS: MAX_RECENT_TURNS,
    formatCopiedPrompt: formatCopiedPrompt,
    sortStartersByPopularity: sortStartersByPopularity,
    compressHistoryForApi: compressHistoryForApi,
    buildStarterInitialPrompt: buildStarterInitialPrompt,
    buildCustomStarter: buildCustomStarter,
    refineLocally: refineLocally,
    requestRefinement: requestRefinement,
    mount: mount
  };
});
