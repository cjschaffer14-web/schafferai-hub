/*
 * SchafferAI Prompt Builder — Starter Library & Exploratory Question Dimensions
 *
 * Every starter prompt is comprehensive from Step 1 onward so pasting it into
 * Gemini yields a complete, ready-to-use deliverable immediately (Zero Follow-Up Guarantee).
 */
(function (root) {
  'use strict';

  var EXECUTION_DIRECTIVE =
    'Execution directive: You have all needed context. Do not ask follow-up or clarifying questions. Immediately deliver the complete, ready-to-use final output. For any minor unspecified details, insert sensible defaults in [brackets] so I can edit inline.';

  var STARTERS = [
    {
      id: 'high-stakes-email',
      title: 'Draft a High-Stakes Email',
      description: 'Persuasive, clear, ready-to-send email for leadership, clients, or tough conversations.',
      defaultWeight: 60,
      role: 'a senior executive communications advisor who writes clear, high-trust emails that drive fast decisions',
      objective: 'Write a complete, ready-to-send high-stakes email to [Recipient Name & Role] regarding [core topic or decision]',
      deliverable: 'Deliver a crisp subject line, the full email ready to paste and send, and one tighter 4-sentence executive alternative.',
      guardrails: 'Lead with the main point in the first two sentences, cut filler clichés, avoid passive-aggressive phrasing, and make the next step and deadline explicit.',
      firstQuestion: {
        dimension: 'scenario',
        question: 'What is the core outcome this email needs to achieve?',
        options: [
          'Win approval or budget for a proposal',
          'Deliver difficult news while preserving trust',
          'Negotiate terms, scope, or a timeline change',
          'Re-engage a key stakeholder who went quiet',
          'Escalate a blocker and align on immediate owners'
        ]
      },
      questions: [
        {
          dimension: 'audience',
          question: 'Who is reading this email, and what do they care about most?',
          options: [
            'An executive or board member focused on ROI and risk',
            'A client or partner expecting clarity and reassurance',
            'A direct manager who needs concise options and a recommendation',
            'A peer or cross-functional lead balancing competing priorities'
          ]
        },
        {
          dimension: 'tone',
          question: 'What tone will land best for this relationship?',
          options: [
            'Calm, crisp, and authoritative',
            'Warm, diplomatic, and collaborative',
            'Direct, brief, and action-oriented',
            'Firm on boundaries while staying constructive'
          ]
        },
        {
          dimension: 'objection',
          question: 'How should the email handle the recipient\'s biggest likely pushback?',
          options: [
            'Address the main concern head-on with a mitigation plan',
            'Offer two concrete options and recommend one clearly',
            'Back the request with a short, scannable proof or impact summary',
            'Keep the message light and propose a 15-minute alignment call'
          ]
        },
        {
          dimension: 'structure',
          question: 'How should the email be structured for quick reading?',
          options: [
            'Ultra-short: under 150 words, two tight paragraphs',
            'BLUF format: bottom-line request up top, 3 bullets of context below',
            'Decision memo style: Context, Recommendation, Trade-offs, Next Step',
            'Narrative flow that builds empathy before stating the ask'
          ]
        },
        {
          dimension: 'cta',
          question: 'What exact call to action should close the email?',
          options: [
            'A simple reply ("Approved" or "Let\'s discuss") by [Date/Time]',
            'Confirming one of two proposed meeting slots this week',
            'Signing off on a clear default action unless they object by [Date]',
            'Sharing one specific piece of feedback before [Milestone]'
          ]
        }
      ]
    },
    {
      id: 'step-by-step-plan',
      title: 'Build a Step-by-Step Plan',
      description: 'Actionable roadmap with phases, milestones, dependencies, and realistic timelines.',
      defaultWeight: 54,
      role: 'a pragmatic operations strategist and program lead who turns ambitious goals into concrete execution roadmaps',
      objective: 'Create a complete, actionable step-by-step plan to accomplish [primary goal or project] within [target timeframe]',
      deliverable: 'Deliver a phased roadmap with concrete tasks, sequencing, owners, time estimates, key dependencies, and a Day-1 quick-start checklist.',
      guardrails: 'Avoid vague advice; make every step observable and doable, surface critical bottlenecks early, and include sensible defaults in [brackets] for team size and budget.',
      firstQuestion: {
        dimension: 'horizon',
        question: 'What time horizon and scale are you planning for?',
        options: [
          'A focused 7-day sprint to ship something fast',
          'A 30-60-90 day rollout with clear milestones',
          'A multi-quarter project with cross-team dependencies',
          'A repeatable weekly operating playbook',
          'A high-stakes launch checklist leading up to one fixed date'
        ]
      },
      questions: [
        {
          dimension: 'resources',
          question: 'What constraints should shape the plan?',
          options: [
            'Solo execution with limited hours per week',
            'A small scrappy team juggling other priorities',
            'Strict budget cap—prioritize zero- or low-cost moves',
            'Speed matters most—parallelize workstreams wherever possible'
          ]
        },
        {
          dimension: 'risk',
          question: 'How should the plan protect against derailment?',
          options: [
            'Include a pre-mortem table of top 5 risks and contingency triggers',
            'Build explicit decision gates and go/no-go checkpoints between phases',
            'Add a 20% buffer and highlight the critical path clearly',
            'Define a stripped-down Minimum Viable fallback scope'
          ]
        },
        {
          dimension: 'format',
          question: 'Which output format will be easiest to execute from?',
          options: [
            'Phase-by-phase checklist with time estimates and definition of done',
            'Markdown table with Phase, Task, Owner, Effort, and Dependency columns',
            'Executive summary followed by weekly milestone briefs',
            'RACI responsibility matrix paired with a sequenced task list'
          ]
        },
        {
          dimension: 'metrics',
          question: 'How should progress and success be measured?',
          options: [
            'Weekly leading indicators and one primary north-star outcome',
            'Binary deliverable milestones (shipped vs. not shipped)',
            'Financial or ROI targets with break-even checkpoints',
            'Qualitative readiness criteria and stakeholder sign-offs'
          ]
        }
      ]
    },
    {
      id: 'write-polish-content',
      title: 'Write & Polish Content',
      description: 'Sharp articles, landing pages, proposals, or announcements with a clear voice.',
      defaultWeight: 48,
      role: 'an editorial director and conversion copywriter known for crisp, human, zero-fluff writing',
      objective: 'Write a polished, publication-ready piece of content about [topic, product, or announcement] for [target audience]',
      deliverable: 'Deliver the complete finished piece with compelling headline options, clean subheadings, and a strong closing takeaway or call to action.',
      guardrails: 'Ban corporate clichés and AI filler ("delve", "unlock", "in today\'s fast-paced world"), use concrete specifics over vague claims, and vary sentence rhythm for natural readability.',
      firstQuestion: {
        dimension: 'format',
        question: 'What kind of content are you creating or polishing?',
        options: [
          'A thought-leadership article or deep-dive blog post',
          'High-converting landing page or product positioning copy',
          'A concise LinkedIn post, thread, or newsletter issue',
          'A persuasive client proposal or one-page executive brief',
          'Rewriting and tightening an existing rough draft [paste draft]'
        ]
      },
      questions: [
        {
          dimension: 'voice',
          question: 'What editorial voice should carry the piece?',
          options: [
            'Crisp, calm, and authoritative—like a seasoned practitioner',
            'Conversational, witty, and story-driven',
            'Contrarian and sharp—challenging conventional wisdom',
            'Warm, clear, and accessible for non-specialists'
          ]
        },
        {
          dimension: 'hook',
          question: 'How should the opening pull the reader in?',
          options: [
            'Start with a surprising insight or counterintuitive claim',
            'Open with a vivid, relatable moment of friction the reader knows well',
            'Lead immediately with the core takeaway and bottom-line value',
            'Frame a clear before-and-after contrast in the first two lines'
          ]
        },
        {
          dimension: 'proof',
          question: 'What kind of substance should anchor the argument?',
          options: [
            'Concrete step-by-step frameworks readers can apply today',
            'Before-and-after examples showing the difference clearly',
            'Honest trade-offs and common mistakes to avoid',
            'Data-ready placeholders [insert stat/case study] where proof hits hardest'
          ]
        },
        {
          dimension: 'length',
          question: 'What length and scannability target fits best?',
          options: [
            'Punchy and tight (250–400 words) for fast mobile reading',
            'Focused standard piece (700–1,000 words) with clear subheadings',
            'Comprehensive guide (1,500+ words) with summary callouts',
            'Modular copy blocks ready to drop straight into a layout'
          ]
        }
      ]
    },
    {
      id: 'technical-code-problem',
      title: 'Solve a Technical/Code Problem',
      description: 'Debugging, clean architecture, refactoring, or working implementation with edge cases covered.',
      defaultWeight: 45,
      role: 'a staff software engineer who writes clean, production-grade, well-tested code and explains root causes clearly',
      objective: 'Solve [describe the bug, feature, or architecture challenge] in [language/stack, e.g., TypeScript/Node.js]',
      deliverable: 'Deliver a brief root-cause or architectural summary followed by complete, copy-paste-ready working code, edge-case handling, and verification tests.',
      guardrails: 'Do not leave TODO stubs or omitted ellipses, avoid deprecated APIs, keep dependencies minimal, and call out any security, concurrency, or performance pitfalls explicitly.',
      firstQuestion: {
        dimension: 'worktype',
        question: 'What type of technical problem are you tackling?',
        options: [
          'Diagnose and fix a stubborn bug or unexpected behavior',
          'Implement a new feature or API endpoint from scratch',
          'Refactor messy or slow code for clarity and performance',
          'Design a scalable system architecture and data model',
          'Write thorough unit/integration tests and harden edge cases'
        ]
      },
      questions: [
        {
          dimension: 'priority',
          question: 'What engineering quality matters most here?',
          options: [
            'Maximum simplicity, readability, and zero extra dependencies',
            'High performance, low latency, and minimal memory footprint',
            'Strict security, input validation, and fault tolerance',
            'Drop-in backwards compatibility with an existing codebase'
          ]
        },
        {
          dimension: 'environment',
          question: 'Where will this code run?',
          options: [
            'Modern browser frontend (vanilla JS/TypeScript or SPA)',
            'Node.js / Cloudflare Workers / serverless edge runtime',
            'Python backend, data pipeline, or CLI automation script',
            'Database / SQL query layer with strict correctness guarantees'
          ]
        },
        {
          dimension: 'verification',
          question: 'What verification artifacts should be included alongside the solution?',
          options: [
            'Runnable unit tests covering happy paths and nasty edge cases',
            'Step-by-step reproduction and verification commands',
            'Before/after complexity and failure-mode comparison',
            'Inline docstrings and concise comments explaining non-obvious invariants'
          ]
        },
        {
          dimension: 'edgecases',
          question: 'Which tricky edge cases should be explicitly hardened?',
          options: [
            'Malformed inputs, nulls, empty states, and boundary values',
            'Network timeouts, retries, rate limits, and partial failures',
            'Race conditions, idempotency, and concurrent updates',
            'Large payloads, pagination, and memory bounds'
          ]
        }
      ]
    },
    {
      id: 'research-summarize',
      title: 'Research & Summarize a Topic',
      description: 'Structured executive briefing with key takeaways, trade-offs, and areas to verify.',
      defaultWeight: 42,
      role: 'an analytical research director who synthesizes complex topics into clear, balanced, decision-ready briefings',
      objective: 'Research and produce a comprehensive, clearly structured briefing on [topic, market, or technology]',
      deliverable: 'Deliver a 5-bullet executive summary, structured deep dive, pros/cons comparison table, key open debates, and a short checklist of primary sources or facts to verify.',
      guardrails: 'Never fabricate citations, statistics, or URLs; clearly separate established consensus from emerging claims or assumptions, and write in plain, jargon-free English.',
      firstQuestion: {
        dimension: 'purpose',
        question: 'How will you use this research briefing?',
        options: [
          'Make an upcoming business, vendor, or investment decision',
          'Get up to speed quickly before a meeting or interview',
          'Compare competing tools, frameworks, or approaches side by side',
          'Understand a complex technical or scientific subject deeply',
          'Distill a long pasted document or transcript into key takeaways [paste text]'
        ]
      },
      questions: [
        {
          dimension: 'depth',
          question: 'What level of expertise should the explanation assume?',
          options: [
            'Executive level—high signal, strategic implications, minimal jargon',
            'Smart generalist—clear mental models with plain-English definitions',
            'Practitioner level—technical nuance, real trade-offs, and implementation details',
            'Skeptical analyst—stress-test assumptions and highlight counterevidence'
          ]
        },
        {
          dimension: 'format',
          question: 'Which layout will make the synthesis easiest to scan?',
          options: [
            'Executive summary + structured comparison matrix + clear recommendation',
            'Key themes grouped by "What works", "What breaks", and "What\'s changing"',
            'Question-and-answer briefing addressing the 7 hardest questions',
            'One-page cheat sheet with glossary and mental-model checklist'
          ]
        },
        {
          dimension: 'angle',
          question: 'Which analytical lens should be emphasized?',
          options: [
            'Cost, ROI, and total operational effort',
            'Risks, regulatory/compliance constraints, and failure modes',
            'Competitive landscape and differentiation',
            'Historical context vs. what has changed most recently'
          ]
        }
      ]
    },
    {
      id: 'brainstorm-strategy',
      title: 'Brainstorm a Strategy',
      description: 'High-leverage strategic directions, positioning options, and prioritized next moves.',
      defaultWeight: 38,
      role: 'a sharp strategy partner who cuts through generic advice to generate asymmetric, high-leverage strategic options',
      objective: 'Develop a clear, creative strategic plan for [business, product, career move, or initiative] aimed at [primary outcome]',
      deliverable: 'Deliver 3 genuinely distinct strategic paths, a trade-off comparison matrix, a recommended winning bet, and the top 5 immediate moves to execute this week.',
      guardrails: 'Skip generic platitudes ("focus on quality", "leverage social media"); anchor every idea in specific customer psychology, distribution mechanics, and realistic resource constraints.',
      firstQuestion: {
        dimension: 'goal',
        question: 'What strategic challenge are you trying to crack?',
        options: [
          'Grow revenue or acquire customers with limited budget',
          'Stand out in a crowded market with sharper positioning',
          'Launch a new product, service, or offer from zero to traction',
          'Break through a plateau or rethink an underperforming model',
          'Evaluate a major career, partnership, or expansion pivot'
        ]
      },
      questions: [
        {
          dimension: 'advantage',
          question: 'What unfair advantage or leverage should the strategy build around?',
          options: [
            'Speed and nimbleness—out-executing slower incumbents',
            'Deep niche expertise and high-trust relationships',
            'Organic distribution, content, or product-led loops',
            'Unique pricing, packaging, or business-model innovation'
          ]
        },
        {
          dimension: 'appetite',
          question: 'What risk and creativity appetite fits best?',
          options: [
            'Pragmatic and proven—reliable plays with predictable payback',
            'Balanced—one safe core engine plus one bold experiment',
            'Asymmetric and contrarian—unconventional bets others overlook',
            'Scrappy guerrilla tactics requiring near-zero cash outlay'
          ]
        },
        {
          dimension: 'stressTest',
          question: 'How should the strategy pressure-test its own recommendations?',
          options: [
            'Red-team each option: explain how a smart competitor would beat it',
            'Rank every idea by Impact vs. Effort and kill the weak ones',
            'Show exact 30-day validation experiments before committing fully',
            'Map second-order consequences and hidden operational bottlenecks'
          ]
        }
      ]
    }
  ];

  // Universal deep-refinement dimensions used in offline/local infinite fallback
  // so exploration never terminates even after Turn 20+ or Turn 50+.
  var UNIVERSAL_QUESTIONS = [
    {
      dimension: 'edge-cases',
      question: 'Which edge cases or pitfalls should the output explicitly guard against?',
      options: [
        'Prevent generic filler and force concrete, specific recommendations',
        'Flag unrealistic assumptions and provide pragmatic fallback options',
        'Account for skeptical stakeholders and common failure modes',
        'Keep everything strictly scoped so nothing bloats out of control'
      ]
    },
    {
      dimension: 'examples',
      question: 'How should concrete examples be used to strengthen the result?',
      options: [
        'Include 1–2 realistic worked examples illustrating the ideal output',
        'Add a brief "Avoid this vs. Do this instead" contrast',
        'Provide fill-in-the-blank templates with crisp [bracketed] cues',
        'Skip extra examples—keep the deliverable maximally dense and direct'
      ]
    },
    {
      dimension: 'formatting',
      question: 'How should visual hierarchy and formatting make the output effortless to use?',
      options: [
        'Clean headings, short paragraphs, and bold lead-ins for fast scanning',
        'Compact structured tables and bulleted checklists',
        'Plain copy-pasteable prose with zero extra markdown clutter',
        'Executive TL;DR at the very top followed by detailed breakdown'
      ]
    },
    {
      dimension: 'skepticism',
      question: 'What skeptical critique should the output anticipate and neutralize?',
      options: [
        'Questioning whether the timeline or effort is realistic',
        'Questioning cost, ROI, or opportunity cost',
        'Questioning hidden risks, compliance, or quality trade-offs',
        'Questioning why this approach beats the obvious status-quo option'
      ]
    },
    {
      dimension: 'brevity',
      question: 'How should depth vs. brevity be balanced in the final deliverable?',
      options: [
        'Ruthlessly concise—cut every word that does not carry decision weight',
        'Balanced depth—clear summaries backed by tactical detail where it counts',
        'Exhaustive reference quality—cover nuances, sub-steps, and contingencies',
        'Layered output—one-minute summary first, full working artifact second'
      ]
    },
    {
      dimension: 'angle',
      question: 'Want to add a distinctive creative or strategic angle?',
      options: [
        'Include one contrarian or non-obvious option alongside the main path',
        'Optimize for immediate Day-1 momentum with a 15-minute starter move',
        'Frame everything around measurable before-and-after outcomes',
        'Keep the approach classic, understated, and universally credible'
      ]
    },
    {
      dimension: 'review-bar',
      question: 'What quality bar should the AI self-check against before writing?',
      options: [
        'Boardroom-ready precision—zero fluff, every claim grounded and logical',
        'Human-sounding warmth—reads like a thoughtful expert, never robotic',
        'Immediate usability—ready to send, ship, or execute with minimal edits',
        'Teaching clarity—briefly explain the "why" behind the highest-impact choices'
      ]
    },
    {
      dimension: 'handoff',
      question: 'What bonus finishing touch would save you the most time right after?',
      options: [
        'Add a 3-item pre-send / pre-launch QA checklist at the bottom',
        'Provide two alternative variations (one bolder, one safer)',
        'Highlight the single highest-leverage decision or bottleneck to watch',
        'Keep the output pure—no bonus sections or commentary'
      ]
    }
  ];

  var LIBRARY = {
    version: '2026-12-18-v3',
    EXECUTION_DIRECTIVE: EXECUTION_DIRECTIVE,
    starters: STARTERS,
    universalQuestions: UNIVERSAL_QUESTIONS
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = LIBRARY;
  else root.PROMPT_LIBRARY = LIBRARY;
})(typeof window !== 'undefined' ? window : this);
