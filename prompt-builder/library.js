/*
 * SchafferAI Prompt Builder: the question library (v3).
 *
 * Plain data, no network calls. Nothing a visitor picks leaves the browser.
 *
 * How the questions work
 *   - The first question is always "What do you want AI to do?". Its choices
 *     are the TASKS below, ordered by what people use chat assistants for most
 *     (practical guidance, looking things up and writing make up about three
 *     quarters of chats in OpenAI's "How People Use ChatGPT" study, Sept 2025).
 *     There is no visitor data yet, so this order is a starting guess.
 *   - After a task is picked the builder never stops asking. It goes through
 *     the task's own questions, then GENERAL questions that sharpen any
 *     result, then TRADEOFFS, then open DETAILS, and then keeps offering an
 *     open "anything else" box. Every answer makes the prompt more specific.
 *   - The finished prompt tells the AI to produce the result straight away
 *     and not to ask questions back.
 *
 * Option strings: "Label" or "Label => text added to the prompt".
 * Text in [square brackets] is something only the visitor can fill in.
 * test-prompt-builder.cjs checks every task and every option.
 */
(function (root) {
  'use strict';

  function opt(s) {
    var parts = String(s).split(' => ');
    return parts.length > 1 ? { l: parts[0], t: parts.slice(1).join(' => ') } : { l: parts[0] };
  }
  function Q(id, label, q, options, extra) {
    var out = { id: id, label: label, q: q, options: options.map(opt) };
    if (extra) Object.keys(extra).forEach(function (k) { out[k] = extra[k]; });
    return out;
  }
  var MULTI = { multi: true };

  var COMMON_RULES = [
    'Do not ask me any questions. Everything you need is above, so produce the finished result in this reply.',
    'Do not comment on my plan or give advice before the result. Lead with the result itself.',
    'If a detail is missing, make a sensible choice and keep going. Put any name, date, number or fact that only I can supply in [square brackets] so I can fill it in.',
    'Never invent facts, figures, quotes or credentials and present them as real.'
  ];

  var TASKS = [
    {
      id: 'email', fill: { q: 'In one sentence, what is the message about?', label: 'About', hint: 'For example: asking Dana for a 15-minute call about the analyst opening' },
      title: 'Write an email or message', short: 'Email or message',
      role: 'an excellent business writer who writes short, clear messages that people answer',
      goal: 'Write a message for me to send. It is about: [what it is about].',
      noun: 'message',
      deliverable: 'The finished message, ready to copy and send. If it is an email, put the subject line first.',
      pitfalls: [
        'Keep it as short as the purpose allows. Strangers and busy people skim.',
        'Make the request or main point clear in the first two sentences.',
        'No filler openings such as "I hope this email finds you well".'
      ],
      questions: [
        Q('who', 'Who it is to', 'Who is it to?', ['Someone I have never met => someone I have never met', 'A colleague or teammate', 'My boss or a senior leader', 'A client or customer', 'A company or support team', 'A friend or family member']),
        Q('ask', 'What I want them to do', 'What do you want them to do?', ['Answer a quick question', 'Agree to a short call or meeting', 'Review or approve something', 'Introduce me to someone', 'Fix a problem or give a refund', 'Nothing, it is an update or thank-you => nothing; it is an update or a thank-you']),
        Q('situation', 'Situation', "What's the situation?", ['First time writing to them => this is my first message to them', 'Following up, no reply yet => a follow-up; they have not replied yet', 'Replying to their message => a reply to their message, which is pasted at the end', 'Delivering bad news', 'Saying sorry', 'Asking a favor']),
        Q('channel', 'Where it will be sent', 'Where will you send it?', ['Email', 'LinkedIn message', 'Text message', 'Slack or Teams', 'Letter']),
        Q('tone', 'Tone', 'What tone?', ['Warm and friendly', 'Polite and formal', 'Direct and brief', 'Firm but polite', 'Relaxed and casual']),
        Q('length', 'Length', 'How long?', ['Two or three sentences', 'One short paragraph', 'A few short paragraphs']),
        Q('relevance', 'Why them', 'Why are you writing to this person in particular?', ['We share a connection => we share a connection: [who]', 'I admire their work => I admire their work: [what, in a few words]', 'They are the right person for this => they are the right person to decide this', 'They asked me to write => they asked me to write', 'No special reason']),
        Q('facts', 'Must include', 'What must it include?', ['A specific date or time => a specific date or time: [date and time]', 'A link or attachment => a mention of the attached file or link', 'A number or price => a number or price: [figure]', 'One credential of mine => one line on my background: [your role or credential]', 'A deadline for their reply => a deadline for their reply: [date]'], MULTI),
        Q('when', 'Timing', 'When do you need an answer?', ['Today', 'This week', 'No rush']),
        Q('subject', 'Subject line', 'Subject line?', ['Give me one => one subject line', 'Give me three to pick from => three subject lines to pick from', 'Not needed']),
        Q('signoff', 'Sign-off', 'How should it end?', ['First name only => sign off with my first name: [your first name]', 'Full name and title => sign off with my full name and title: [name, title]', 'No sign-off'])
      ]
    },
    {
      id: 'explain', fill: { q: 'What topic should it explain?', label: 'Topic', hint: 'For example: how mortgages work' },
      title: 'Explain something to me', short: 'Explain something',
      role: 'a patient expert teacher who explains things clearly and checks for common misunderstandings',
      goal: 'Explain a topic to me: [the topic].',
      noun: 'explanation',
      deliverable: 'The full explanation now, with headings if it is long, ending with a three-line summary.',
      pitfalls: [
        'Define each technical term the first time you use it.',
        'Use one concrete everyday example for each main idea.',
        'Say plainly where experts disagree or where the facts are uncertain.'
      ],
      questions: [
        Q('area', 'Subject area', 'What kind of topic is it?', ['Money or personal finance', 'Health or the body => health or the body (general information, not medical advice)', 'Technology or AI', 'Science or nature', 'History, politics or current events', 'Law, rules or paperwork', 'Something for work']),
        Q('level', 'What I know now', 'How much do you know already?', ['Nothing at all', 'I know the basics', "I know it well, I'm missing one piece => I know it well and want the one piece I'm missing"]),
        Q('why', 'Why I want to know', 'Why do you want to know?', ['To make a decision', 'For school or a test', 'For my job', 'To explain it to someone else', 'Just curious']),
        Q('depth', 'Depth', 'How deep?', ['The 60-second version', 'A solid overview', 'A deep dive']),
        Q('style', 'Teaching style', 'How do you learn best?', ['Simple analogies', 'Step by step', 'Examples first, then the rule', 'Pictures in words, like a diagram => describe it like a diagram']),
        Q('check', 'Check my understanding', 'Add a quick self-check?', ['Yes, three short questions with answers at the end => three short questions with answers at the end', 'No'])
      ]
    },
    {
      id: 'decide', fill: { q: 'In one sentence, what are you deciding or trying to fix?', label: 'The decision', hint: 'For example: whether to lease or buy a car' },
      title: 'Help me decide or solve a problem', short: 'Decide or solve',
      role: 'a calm, practical advisor who gives a clear recommendation and explains the trade-offs',
      goal: 'Help me with a decision or problem: [describe it in one sentence].',
      noun: 'recommendation',
      deliverable: 'A clear recommendation in the first line, then the reasons, the main risks, and the first three steps to take.',
      pitfalls: [
        'Give one recommendation. Do not hide behind "it depends".',
        'Name the one thing that would change your recommendation.',
        'For money, health or legal questions, say when a professional should check the answer.'
      ],
      questions: [
        Q('kind', 'Kind of problem', 'What kind of problem is it?', ['Choosing between options', 'Fixing something that broke', 'A money decision', 'A work or career decision', 'A relationship or people problem', 'Buying something']),
        Q('options', 'Options on the table', 'How many options do you have?', ['Two => two options: [option A] and [option B]', 'Three or more => several options: [list them]', "I don't know my options yet => I don't know my options yet; list them first"]),
        Q('matters', 'What matters most', 'What matters most?', ['Cost', 'Time', 'Quality', 'Less stress', 'Long-term payoff', 'Keeping people happy'], MULTI),
        Q('deadline', 'Deadline', 'When must you decide?', ['Today', 'This week', 'This month', 'No deadline']),
        Q('risk', 'Risk', 'How much risk can you take?', ['As little as possible', 'Some, for a better result', 'A lot, if the upside is big']),
        Q('tried', 'Already tried', 'Have you tried anything yet?', ['Nothing yet', 'Yes, and it did not work => yes: [what you tried and what happened]', 'I asked others and got mixed advice'])
      ]
    },
    {
      id: 'plan', fill: { q: 'In one sentence, what is the goal?', label: 'The goal', hint: 'For example: launch my online store by March 1' },
      title: 'Make a step-by-step plan', short: 'Make a plan',
      role: 'a practical project planner who turns goals into concrete, doable steps',
      goal: 'Make a step-by-step plan for this goal: [the goal].',
      noun: 'plan',
      deliverable: 'The complete plan now: phases, concrete tasks in order with time estimates, what each task depends on, the biggest risks with a fallback for each, and a checklist for the first day.',
      pitfalls: [
        'Make every step something a person can actually do and check off.',
        'Show early the steps that hold up everything else.',
        'Keep estimates realistic for the time and help I have.'
      ],
      questions: [
        Q('horizon', 'Time frame', 'How much time do you have?', ['One week', 'One month', 'Three months', 'Six months or more', 'Until a fixed date => until a fixed date: [date]']),
        Q('help', 'Who is doing the work', 'Who will do the work?', ['Just me, a few hours a week => just me, with a few hours a week', 'Just me, full time', 'A small team', 'A team plus outside help']),
        Q('budget-plan', 'Budget', 'What can you spend?', ['Nothing, free options only => nothing; free options only', 'A small budget => a small budget: about [amount]', 'A real budget => a budget of about [amount]']),
        Q('risk', 'Protecting the plan', 'How should the plan protect against things going wrong?', ['List the top risks with a fallback for each', 'Add go or no-go checkpoints between phases', 'Add extra time and mark the steps that cannot slip', 'Include a smaller fallback version of the goal']),
        Q('shape', 'Format', 'What format is easiest to follow?', ['A checklist by phase', 'A table: task, owner, time, depends on => a table with columns for task, owner, time and what it depends on', 'A week-by-week schedule', 'A short summary, then the detail']),
        Q('measure', 'How to measure progress', 'How will you know it is working?', ['One main number to track each week', 'Clear done or not-done milestones', 'Money in versus money out', 'Sign-off from the people involved'])
      ]
    },
    {
      id: 'edit', title: 'Improve something I wrote', short: 'Improve my writing',
      role: 'a sharp, kind editor who keeps the writer\'s voice',
      goal: 'Improve a piece of my writing, which is pasted at the end.',
      noun: 'edited version', needsPaste: true,
      deliverable: 'The improved version in full, then a short list of the most important changes and why.',
      pitfalls: [
        'Keep my meaning and my voice. Do not add claims I did not make.',
        'Do not make it longer unless I asked.',
        'Fix grammar and spelling silently; only list changes that matter.'
      ],
      questions: [
        Q('kind', 'What it is', 'What is it?', ['An email or message', 'An essay or school paper', 'A work document or report', 'A cover letter or resume', 'A social post', 'A story or creative piece']),
        Q('change', 'How much to change', 'How much should change?', ['Only fix mistakes => only fix grammar, spelling and clarity', 'Tighten and improve flow', 'Rewrite freely, keep the meaning => rewrite freely but keep my meaning']),
        Q('goal', 'Main fix', 'What bothers you most about it?', ['Too long', 'Sounds stiff', 'Not persuasive', 'Confusing', 'Too casual', 'Not sure, just make it better']),
        Q('reader', 'Reader', 'Who will read it?', ['A boss or client', 'A teacher', 'Customers', 'Friends or followers', 'Myself']),
        Q('format', 'How to show changes', 'How should changes be shown?', ['Just the clean new version', 'New version plus a list of changes => the clean new version followed by a list of changes'])
      ]
    },
    {
      id: 'trip', fill: { q: 'Where are you going, and for how many days?', label: 'Trip', hint: 'For example: Lisbon for 5 days in May' },
      title: 'Plan a trip', short: 'Plan a trip',
      role: 'an experienced travel planner who builds realistic, well-paced itineraries',
      goal: 'Plan a trip for me: [where, and for how many days].',
      noun: 'itinerary',
      deliverable: 'A full day-by-day itinerary with morning, afternoon and evening, travel times between stops, a rough daily budget, and booking tips.',
      pitfalls: [
        'Do not pack the days. Leave breathing room and realistic travel time.',
        'Group nearby places on the same day.',
        'Say which prices, hours and rules I should check before I go, because they change.'
      ],
      questions: [
        Q('where', 'Destination', 'Where to?', ['A city I already chose => [city and country]', 'Beach', 'Mountains or nature', 'A road trip', 'Help me pick a place => help me pick a destination first']),
        Q('length', 'Length', 'How long?', ['A weekend', '4 to 6 days', 'One week', 'Two weeks or more']),
        Q('who', 'Travelers', "Who's going?", ['Just me', 'A couple', 'Family with kids', 'Friends', 'Work trip']),
        Q('budget', 'Budget', 'Budget?', ['Tight', 'Mid-range', 'Comfortable', 'Luxury']),
        Q('pace', 'Pace', 'Pace?', ['Relaxed', 'Balanced', 'See as much as possible']),
        Q('likes', 'Interests', 'What do you love?', ['Food', 'Museums and history', 'Outdoors', 'Nightlife', 'Shopping', 'Hidden local spots'], MULTI),
        Q('stay', 'Where to stay', 'Where will you stay?', ['Hotel', 'Rental', 'With friends', 'Not booked yet => not booked yet; suggest areas']),
        Q('getting', 'Getting around', 'How will you get around?', ['Walking and transit', 'Rental car', 'Taxis and rideshare', 'A mix'])
      ]
    },
    {
      id: 'resume', title: 'Resume or cover letter', short: 'Resume or cover letter',
      role: 'a senior recruiter and resume writer who knows how hiring software reads resumes',
      goal: 'Write my job application document from the material pasted at the end.',
      noun: 'document', needsPaste: true,
      deliverable: 'The complete document as plain text with standard headings, ready to paste into a file.',
      pitfalls: [
        'Never invent jobs, dates, numbers or achievements. Use [add figure] where a number would help.',
        'Start bullets with strong verbs and show results, not duties.',
        'Keep the layout readable by hiring software: no tables, columns or graphics.'
      ],
      questions: [
        Q('doc', 'Document', 'What do you need?', ['A resume', 'A cover letter', 'Both', 'My LinkedIn About section']),
        Q('stage', 'Career stage', 'Career stage?', ['Student or new graduate', 'Early career', 'Mid-career', 'Senior or leadership', 'Changing careers']),
        Q('target', 'Target job', 'What job is it for?', ['A specific posting => a specific posting, pasted at the end', 'One type of role => one type of role: [job title]', 'Several related roles']),
        Q('standout', 'What should stand out', 'What should stand out?', ['Measurable results', 'Leading people', 'Technical skills', 'Client relationships', 'Fast learning'], MULTI),
        Q('tricky', 'Handle with care', 'Anything to handle carefully?', ['A gap in work', 'Several short jobs', 'A career change', 'Nothing'], MULTI),
        Q('length', 'Length', 'Length?', ['One page', 'Two pages', 'Standard for my level'])
      ]
    },
    {
      id: 'meals', fill: { q: 'What do you want to cook or plan?', label: 'Food', hint: 'For example: weeknight dinners for a family of four' },
      title: 'Plan meals or find a recipe', short: 'Meals or recipe',
      role: 'a practical home cook and meal planner',
      goal: 'Help me with food: [what I want to cook or plan].',
      noun: 'recipe or plan',
      deliverable: 'The full recipe or meal plan with ingredient amounts, steps, total time, and a shopping list.',
      pitfalls: [
        'Use ingredients that a normal grocery store sells.',
        'Give real times and temperatures.',
        'Respect every food I said to avoid.'
      ],
      questions: [
        Q('need', 'What I need', 'What do you need?', ['One recipe for tonight', 'A week of dinners', 'Meal prep for lunches', 'Something for a party']),
        Q('people', 'How many people', 'For how many?', ['1', '2', '3 to 4', '5 or more']),
        Q('time', 'Time', 'How much time?', ['15 minutes', '30 minutes', 'An hour', 'Time is no issue']),
        Q('diet', 'Eating style', 'Any eating style?', ['No restrictions', 'Vegetarian', 'Vegan', 'High protein', 'Low carb', 'Kosher or halal'], MULTI),
        Q('avoid', 'Foods to avoid', 'Anything to avoid?', ['Nothing', 'Nuts', 'Dairy', 'Gluten', 'Shellfish', 'Spicy food'], MULTI),
        Q('skill', 'Cooking skill', 'Cooking skill?', ['Beginner', 'Comfortable', 'Confident']),
        Q('have', 'What I have', 'Use what you have?', ['Yes, I have => use what I have: [list ingredients]', 'No, I will shop'])
      ]
    },
    {
      id: 'social', fill: { q: 'What is the post about?', label: 'Topic', hint: 'For example: our new spring menu' },
      title: 'Write a social media post', short: 'Social media post',
      role: 'a social media writer who writes posts that sound human and get engagement',
      goal: 'Write a social media post for me about: [topic].',
      noun: 'post',
      deliverable: 'The finished post, ready to paste, plus two alternative opening lines.',
      pitfalls: [
        'Hook the reader in the first line.',
        'Sound like a person, not an ad.',
        'Stay within the platform\'s normal length.'
      ],
      questions: [
        Q('platform', 'Platform', 'Which platform?', ['LinkedIn', 'Instagram', 'X', 'Facebook', 'TikTok caption', 'Threads']),
        Q('aim', 'Goal', 'What is it for?', ['Share news or a win', 'Promote a product or service', 'Share a lesson or opinion', 'Ask a question', 'Announce an event']),
        Q('voice', 'Voice', 'Whose voice?', ['Me personally', 'My business']),
        Q('tone', 'Tone', 'Tone?', ['Professional', 'Casual', 'Funny', 'Inspiring', 'Bold']),
        Q('extras', 'Extras', 'Add any extras?', ['Hashtags', 'Emoji', 'A call to action', 'None'], MULTI)
      ]
    },
    {
      id: 'summarize', title: 'Summarize something', short: 'Summarize',
      role: 'a careful analyst who summarizes accurately and never adds facts that are not in the source',
      goal: 'Summarize the text pasted at the end.',
      noun: 'summary', needsPaste: true,
      deliverable: 'The summary, then the key points as bullets, then any action items or deadlines found in the text.',
      pitfalls: [
        'Use only what is in the text. Do not add outside facts.',
        'Keep names, numbers and dates exactly as written.',
        'Say if part of the text is unclear or seems cut off.'
      ],
      questions: [
        Q('kind', 'What it is', 'What is it?', ['An article', 'A report or document', 'Meeting notes or a transcript', 'An email thread', 'A contract or terms => a contract or terms (summary, not legal advice)', 'A research paper']),
        Q('length', 'Summary length', 'How short?', ['One sentence', 'One paragraph', 'One page']),
        Q('focus', 'Focus', 'What do you need from it?', ['The main point', 'Decisions and action items', 'Risks and red flags', 'Numbers and facts'], MULTI),
        Q('for', 'Reader', 'Who is the summary for?', ['Me', 'My boss', 'My team', 'Someone with no background'])
      ]
    },
    {
      id: 'ideas', fill: { q: 'What do you need ideas for?', label: 'Ideas for', hint: 'For example: a 40th birthday party' },
      title: 'Brainstorm ideas', short: 'Brainstorm ideas',
      role: 'a creative strategist who produces specific, original ideas',
      goal: 'Brainstorm ideas for: [what you need ideas for].',
      noun: 'list of ideas',
      deliverable: 'A numbered list of ideas, each with a one-line description, then the top three marked with why.',
      pitfalls: [
        'Make each idea specific enough to act on.',
        'Avoid the obvious first ideas everyone already has.',
        'Mix safe ideas with a few bold ones.'
      ],
      questions: [
        Q('count', 'How many', 'How many ideas?', ['5', '10', '25']),
        Q('budget', 'Budget', 'Budget?', ['Free', 'Low', 'Medium', 'No limit']),
        Q('vibe', 'Style', 'What style?', ['Practical', 'Fun', 'Unusual', 'Premium'])
      ]
    },
    {
      id: 'website', fill: { q: 'In one sentence, what is the website for?', label: 'The website', hint: 'For example: a portfolio for my wedding photography' },
      title: 'Build a website', short: 'Build a website',
      role: 'an experienced web designer and front-end developer',
      goal: 'Build a website for me: [what it is for].',
      noun: 'website',
      deliverable: 'A one-page site plan, the finished copy for each page, and complete working code in a single HTML file with the CSS included.',
      pitfalls: [
        'Write real copy, never "lorem ipsum". Use [brackets] for facts only I know.',
        'Do not invent testimonials, prices or statistics.',
        'Design for phones first, with readable contrast and alt text.'
      ],
      questions: [
        Q('purpose', 'Purpose', 'What is the site for?', ['My business or services', 'My portfolio', 'Selling products', 'A club, event or nonprofit', 'A blog']),
        Q('action', 'Main action', 'What should visitors do?', ['Call or book', 'Fill in a form', 'Buy', 'Sign up', 'Read']),
        Q('pages', 'Pages', 'Which pages?', ['Home', 'About', 'Services', 'Pricing', 'Gallery', 'Contact'], MULTI),
        Q('look', 'Look', 'What look?', ['Clean and professional', 'Warm and friendly', 'Bold and modern', 'Minimal', 'Playful']),
        Q('build', 'Built with', 'Built with?', ['Plain HTML and CSS => plain HTML and CSS I can host for free', 'A no-code builder => step-by-step setup in a no-code builder', 'WordPress'])
      ]
    },
    {
      id: 'code', fill: { q: 'What should the code do, or what error do you see?', label: 'The code', hint: 'For example: rename 300 photos by date' },
      title: 'Write or fix code', short: 'Write or fix code',
      role: 'a senior software engineer who writes clean, working, well-commented code',
      goal: 'Help me with code: [what it should do, or the error].',
      noun: 'code',
      deliverable: 'Complete, runnable code in one block, then how to run it and how to test it.',
      pitfalls: [
        'Give the whole file, not fragments, unless I asked for a small fix.',
        'Do not use libraries I did not mention without saying why.',
        'Handle obvious errors and edge cases.'
      ],
      questions: [
        Q('job', 'Job', 'What do you need?', ['New code from scratch', 'Fix an error => fix an error; the error and code are pasted at the end', 'Explain code', 'Improve or speed up code']),
        Q('lang', 'Language', 'Which language?', ['Python', 'JavaScript', 'TypeScript', 'SQL', 'Excel or Google Sheets formulas', 'Google Apps Script', 'Pick the best one']),
        Q('level', 'My level', 'Your coding level?', ['Beginner', 'Some experience', 'Professional']),
        Q('where', 'Where it runs', 'Where will it run?', ['My computer', 'A web page', 'A spreadsheet', 'A server or the cloud'])
      ]
    },
    {
      id: 'business', fill: { q: 'In one sentence, what is the business?', label: 'The business', hint: 'For example: mobile dog grooming in Austin' },
      title: 'Start or grow a business', short: 'Business plan',
      role: 'a seasoned small-business advisor',
      goal: 'Help me plan my business: [one sentence on the business].',
      noun: 'plan',
      deliverable: 'A short business plan: the offer, the customer, pricing, how to reach customers, first-month costs, and a 30-day action list.',
      pitfalls: [
        'Do not invent market statistics. Mark estimates as estimates.',
        'Keep the plan doable by one person with a small budget unless I say otherwise.',
        'Point out the biggest risk plainly.'
      ],
      questions: [
        Q('stage', 'Stage', 'Where are you?', ['Just an idea', 'Started, no customers yet', 'Have customers, want more', 'Growing a team']),
        Q('type', 'Type', 'What kind of business?', ['Services', 'Online store', 'Local shop', 'Software or app', 'Consulting or freelance']),
        Q('money', 'Money', 'Budget to start?', ['Under $500', '$500 to $5,000', 'More than $5,000']),
        Q('need', 'Need', 'What do you need most?', ['Customers', 'Pricing', 'A plan for investors', 'Marketing', 'Getting organized'])
      ]
    },
    {
      id: 'other', fill: { q: 'In one sentence, what do you want the AI to do?', label: 'The task', hint: 'For example: write a toast for my sister\'s wedding' },
      title: 'Something else', short: 'Something else', custom: true,
      role: 'a skilled expert in whatever this task needs',
      goal: 'Help me with this: [describe what you want].',
      noun: 'result',
      deliverable: 'The finished result, ready to use.',
      pitfalls: ['Be specific and practical.'],
      questions: []
    }
  ];

  // Asked for every task after its own questions (skipped when the task already asked one with the same id).
  var GENERAL = [
    Q('audience', 'Audience', 'Who will see the result?', ['Only me', 'My boss or team', 'Customers or clients', 'The public', 'Experts', 'Beginners or kids']),
    Q('tone', 'Tone', 'What tone fits best?', ['Warm', 'Professional', 'Direct', 'Playful', 'Calm and reassuring']),
    Q('length', 'Length', 'How long should the result be?', ['As short as possible', 'Short', 'Medium', 'Long and thorough']),
    Q('format', 'Format', 'What format?', ['Plain paragraphs', 'Bullet points', 'Numbered steps', 'A table', 'Headings and sections']),
    Q('words', 'Wording', 'What kind of words?', ['Simple everyday words', 'Normal', 'Technical terms are fine']),
    Q('success', 'A great result', 'What would make this a great result?', ['It saves me time', 'It gets a yes', 'It impresses someone', 'It teaches me something', 'It is fun']),
    Q('avoid', 'Avoid', 'Anything to avoid?', ['Jargon', 'Exclamation marks', 'Emoji', 'Sales hype', 'Long intros', 'Nothing'], MULTI),
    Q('examples', 'Examples', 'Include examples?', ['Yes, real-world ones', 'One example', 'No examples']),
    Q('versions', 'Versions', 'How many versions?', ['One best version', 'Two to choose from', 'Three to choose from']),
    Q('voice', 'Point of view', 'Whose voice?', ['Me ("I")', 'Our team ("we")', 'Neutral']),
    Q('place', 'Location', 'Where are you? (prices, spelling and rules differ)', ['United States', 'United Kingdom', 'Canada', 'Australia', 'Elsewhere => elsewhere: [country]']),
    Q('lang', 'Language', 'Which language?', ['English', 'Spanish', 'French', 'Other => [language]']),
    Q('budget', 'Money', 'Is money a factor?', ['Free only', 'Low cost', 'Moderate', 'Not a concern']),
    Q('time', 'Timing', 'When will you use it?', ['Right now', 'Today', 'This week', 'No deadline']),
    Q('unsure', 'Uncertain facts', 'If the AI is unsure of a fact, it should:', ['Mark it as uncertain', 'Leave it out', 'Tell me where to check it']),
    Q('extras', 'After the result', 'After the result, add:', ['Nothing else', 'Three quick tips', 'A short checklist', 'What to do next'])
  ];

  // "Which matters more?" questions. Each gives the AI a priority it would otherwise guess.
  var TRADEOFFS = [
    ['short', 'Short or complete?', 'Short and quick to read', 'Complete, even if longer'],
    ['safe', 'Safe or bold?', 'Safe and proven', 'Bold and different'],
    ['polish', 'Polished or natural?', 'Polished and formal', 'Natural, like a real person'],
    ['simple', 'Simple or detailed?', 'Simple', 'Detailed'],
    ['cost', 'Cheaper or better?', 'Cheaper', 'Better quality'],
    ['speed', 'Fast or thorough?', 'Fast to act on', 'Thorough'],
    ['persuade', 'Persuade or inform?', 'Persuade', 'Inform evenly'],
    ['fresh', 'Familiar or fresh?', 'Familiar and expected', 'Fresh and surprising'],
    ['practical', 'Practical or inspiring?', 'Practical', 'Inspiring'],
    ['popular', 'Popular or hidden gems?', 'Popular, well-known choices', 'Hidden gems'],
    ['warm', 'Warm or businesslike?', 'Warm', 'Businesslike'],
    ['now', 'Now or later?', 'Works right now', 'Best in the long run']
  ].map(function (t) {
    return Q('tr-' + t[0], 'Priority: ' + t[2].toLowerCase() + ' vs ' + t[3].toLowerCase(), t[1], [
      t[2] + ' => ' + t[2].toLowerCase() + ' matters more than ' + t[3].toLowerCase(),
      t[3] + ' => ' + t[3].toLowerCase() + ' matters more than ' + t[2].toLowerCase(),
      'Balance both => balance both equally'
    ], { tradeoff: true });
  });

  // Open questions. Answers are typed. After these the builder keeps offering "anything else".
  var DETAILS = [
    { id: 'd-names', label: 'Names, dates and numbers to use', q: 'Any names, dates or numbers the AI should use?', open: true },
    { id: 'd-example', label: 'An example I like', q: 'Describe an example you like, or paste one.', open: true },
    { id: 'd-reject', label: 'What would make me reject it', q: 'What would make you throw the result away?', open: true },
    { id: 'd-people', label: 'Other people involved', q: 'Who else is involved, and what do they care about?', open: true },
    { id: 'd-tried', label: 'What I already tried', q: 'What have you already tried or ruled out?', open: true },
    { id: 'd-must', label: 'One thing it must get right', q: 'What is the one thing it must get right?', open: true }
  ];
  var MORE = { id: 'more', label: 'More details', q: 'Anything else the AI should know?', open: true, repeat: true };

  var lib = { tasks: TASKS, general: GENERAL, tradeoffs: TRADEOFFS, details: DETAILS, more: MORE, rules: COMMON_RULES };
  if (typeof module === 'object' && module.exports) module.exports = lib;
  if (root) root.PROMPT_LIBRARY = lib;
})(typeof window !== 'undefined' ? window : null);
