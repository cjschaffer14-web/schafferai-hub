/*
 * SchafferAI Prompt Builder: the prompt library.
 *
 * Plain data, no network calls. Each task is one popular thing people ask an
 * AI to do. Each question turns one hidden guess into a stated fact.
 *   l = the label shown on the button
 *   t = the wording added to the prompt (defaults to the label)
 * Text in [square brackets] is a placeholder the visitor fills in.
 * To add a task, copy one block and keep the same shape; test-prompt-builder.cjs
 * checks every task.
 */
(function (root) {
  'use strict';

  var START_QUESTION = {
    id: 'start',
    label: 'How to begin',
    q: 'How should the AI begin?',
    why: 'Questions first catch misunderstandings before the AI puts effort into the wrong thing.',
    options: [
      { l: 'Ask me questions first, then do the work', t: 'questions-first' },
      { l: 'Give me a first draft now, then ask what to improve', t: 'draft-first' },
      { l: 'Show me 2 or 3 different directions to choose from', t: 'options-first' }
    ]
  };

  var TASKS = [
    {
      id: 'website',
      title: 'Build a website',
      naive: 'Build me a website.',
      blurb: 'Plan the pages, write the words and get build steps or code.',
      role: 'an experienced web designer and front-end developer who builds sites for small businesses, freelancers and community groups',
      goal: 'Help me plan and build a website.',
      questions: [
        { id: 'purpose', label: 'What the site is for', q: 'What is the site for?', why: 'The purpose decides which pages and features matter.',
          options: [{ l: 'Promote my business or services' }, { l: 'Show my portfolio or personal brand' }, { l: 'Sell products online' }, { l: 'Share information for a club, event or nonprofit' }, { l: 'A blog or newsletter' }] },
        { id: 'audience', label: 'Who it needs to win over', q: 'Who should the site win over?', why: 'Copy written for a named reader converts better than copy written for everyone.',
          options: [{ l: 'Local customers who will call or visit' }, { l: 'Clients who hire me for projects' }, { l: 'Shoppers comparing options' }, { l: 'Members, donors or volunteers' }, { l: 'Readers who find me through search' }] },
        { id: 'action', label: 'Main action for visitors', q: 'What should a visitor do first?', why: 'One clear call to action shapes the layout of every page.',
          options: [{ l: 'Call me or book an appointment' }, { l: 'Fill in a contact form' }, { l: 'Buy something' }, { l: 'Sign up for updates' }, { l: 'Read, then come back later' }] },
        { id: 'pages', label: 'Pages needed', q: 'Which pages do you need?', multi: true, why: 'Naming the pages stops the AI from building too much or too little.',
          options: [{ l: 'Home' }, { l: 'About' }, { l: 'Services or products' }, { l: 'Pricing' }, { l: 'Portfolio or gallery' }, { l: 'Blog' }, { l: 'FAQ' }, { l: 'Contact' }] },
        { id: 'build', label: 'How it will be built', q: 'How do you want it built?', why: 'Advice for a no-code builder and for hand-written code are completely different.',
          options: [{ l: 'A no-code builder I can edit myself', t: 'a no-code website builder I can edit myself (such as Squarespace or Wix)' }, { l: 'WordPress' }, { l: 'Plain HTML, CSS and JavaScript', t: 'plain HTML, CSS and JavaScript that I can host for free' }, { l: 'Whatever costs least to run', t: 'whatever costs least to run each month' }] },
        { id: 'style', label: 'Look and feel', q: 'What should it feel like?', why: 'A named mood gives the AI a design direction instead of a generic template.',
          options: [{ l: 'Clean and professional' }, { l: 'Warm and friendly' }, { l: 'Bold and modern' }, { l: 'Minimal and calm' }, { l: 'Playful' }] },
        { id: 'content', label: 'Content I already have', q: 'How much content do you already have?', why: 'Tells the AI whether to edit your words or write new ones.',
          options: [{ l: 'Text and photos are ready', t: 'my text and photos are ready; I will paste the text: [paste your text here]' }, { l: 'Some notes; help me write', t: 'some rough notes; help me turn them into finished copy' }, { l: 'Nothing yet; write it for me', t: 'nothing yet; write the copy for me and ask me for the facts you need' }] }
      ],
      pitfalls: [
        'Do not start writing code before we agree on the pages, sections and copy.',
        'Do not use placeholder "lorem ipsum" text. Write real copy, or mark clearly in [brackets] what I must supply.',
        'Do not invent testimonials, client names, prices or statistics.',
        'Design for phones first and meet basic accessibility: readable contrast, alt text for images, and keyboard navigation.',
        'Do not recommend paid tools, themes or plugins without saying what they cost.'
      ],
      deliverable: 'First a one-page site plan (pages, sections on each page and the main call to action). Then the copy for each page. Then build steps or code for the method I chose.'
    },
    {
      id: 'resume',
      title: 'Write or update my resume',
      naive: 'Write my resume.',
      blurb: 'A resume that gets past screening software and reads well to people.',
      role: 'a senior recruiter and professional resume writer who knows how applicant tracking systems read resumes',
      goal: 'Help me write a resume that gets interviews for the roles I want.',
      questions: [
        { id: 'stage', label: 'Career stage', q: 'Where are you in your career?', why: 'Length, order of sections and what to emphasize all depend on career stage.',
          options: [{ l: 'Student or recent graduate' }, { l: 'Early career (1 to 4 years)' }, { l: 'Mid-career (5 to 12 years)' }, { l: 'Senior or leadership (12+ years)' }, { l: 'Changing careers' }] },
        { id: 'target', label: 'Target job', q: 'Do you have a target job?', why: 'A resume tailored to one posting beats a general one.',
          options: [{ l: "Yes, I'll paste a job posting", t: 'one specific posting: [paste the job posting here]' }, { l: 'One type of role in one industry', t: 'one type of role: [job title] in [industry]' }, { l: 'Two or three related roles', t: 'two or three related roles: [list the job titles]' }] },
        { id: 'source', label: 'What I can give you', q: 'What can the AI work from?', why: 'Starting from your real history prevents invented details.',
          options: [{ l: 'My current resume', t: 'my current resume: [paste your resume here]' }, { l: 'My LinkedIn profile text', t: 'my LinkedIn profile text: [paste it here]' }, { l: 'Rough notes about my jobs', t: 'rough notes about my jobs: [paste your notes here]' }, { l: 'Nothing written; interview me', t: 'nothing written yet, so interview me about each job' }] },
        { id: 'strengths', label: 'What should stand out', q: 'What do you want to stand out?', multi: true, why: 'Tells the AI which achievements to lead with.',
          options: [{ l: 'Measurable results' }, { l: 'Leading people' }, { l: 'Technical skills' }, { l: 'Client and customer relationships' }, { l: 'Range and fast learning' }] },
        { id: 'tricky', label: 'Things to handle carefully', q: 'Anything tricky to explain?', multi: true, why: 'The AI can only handle a gap well if it knows the gap is there.',
          options: [{ l: 'A gap in employment' }, { l: 'Several short jobs' }, { l: 'A career change' }, { l: 'Freelance or contract work' }, { l: 'Nothing tricky' }] },
        { id: 'length', label: 'Length', q: 'How long should it be?', why: 'Stops the AI from padding or cutting good material.',
          options: [{ l: 'One page' }, { l: 'Two pages' }, { l: 'Whatever is standard for my level' }] }
      ],
      pitfalls: [
        'Never invent jobs, titles, dates, numbers or achievements. Ask me for real figures, or leave a clear [add figure] marker.',
        'Avoid empty phrases such as "results-driven team player" and "responsible for".',
        'Start each bullet with a strong verb and show the result, not just the duty.',
        'Keep the layout readable by applicant tracking systems: no tables, columns, text boxes or graphics.',
        'Use the posting\'s key terms only where they are true of me.'
      ],
      deliverable: 'The full resume as plain text with standard headings, followed by a short list of what you changed and why.'
    },
    {
      id: 'cover-letter',
      title: 'Write a cover letter',
      naive: 'Write a cover letter for this job.',
      blurb: 'A specific, short letter that gives a reason to call you.',
      role: 'a hiring manager and career coach who has read thousands of cover letters',
      goal: 'Help me write a cover letter for a specific job.',
      questions: [
        { id: 'posting', label: 'The job', q: 'What do you know about the job?', why: 'A letter can only be specific if the AI sees what the employer asked for.',
          options: [{ l: "I'll paste the full job posting", t: 'here is the job posting: [paste the job posting here]' }, { l: 'Company and job title only', t: 'the company is [company] and the title is [job title]' }] },
        { id: 'why', label: 'Why this company', q: 'Why do you want this company?', why: 'A real reason is what separates a letter from a template.',
          options: [{ l: 'I admire their product or mission', t: 'I admire their product or mission: [say what, in a sentence]' }, { l: 'I have a referral or personal connection', t: 'I have a referral or personal connection: [who, and how you know them]' }, { l: 'The role fits my skills exactly' }, { l: "It's the next step in my career" }] },
        { id: 'proof', label: 'Strongest proof', q: "What's your strongest proof you can do the job?", why: 'One concrete example persuades more than a list of adjectives.',
          options: [{ l: 'A result with numbers', t: 'a result with numbers: [describe it]' }, { l: "A similar role I've held", t: 'a similar role I have held: [title and employer]' }, { l: 'A project that matches their needs', t: 'a project that matches their needs: [describe it]' }, { l: 'Skills from another field', t: 'skills that carry over from another field: [which field and skills]' }] },
        { id: 'tone', label: 'Tone', q: 'What tone fits the company?', why: 'A startup and a law firm expect very different letters.',
          options: [{ l: 'Formal' }, { l: 'Warm and professional' }, { l: 'Confident and direct' }, { l: 'Enthusiastic' }] },
        { id: 'length', label: 'Length', q: 'How long?', why: 'Most hiring managers skim; a target length keeps it tight.',
          options: [{ l: 'Short (under 250 words)' }, { l: 'Standard (250 to 400 words)' }] }
      ],
      pitfalls: [
        'Do not restate my resume line by line.',
        'Open with something specific to this company and role, not "I am writing to apply".',
        'Do not invent facts about the company. Use only the posting and what I tell you, or ask me.',
        'Skip clichés such as "I believe I would be a great fit".',
        'End with a clear, confident next step.'
      ],
      deliverable: 'The letter, ready to paste, plus one alternative opening line.'
    },
    {
      id: 'business-plan',
      title: 'Write a business plan',
      naive: 'Write a business plan for my idea.',
      blurb: 'A plan a lender, investor or partner can actually check.',
      role: 'a small-business advisor who has helped founders write plans for banks, investors and grant panels',
      goal: 'Help me write a business plan.',
      questions: [
        { id: 'stage', label: 'Stage', q: 'Where is the business today?', why: 'An idea needs validation; a running business needs growth numbers.',
          options: [{ l: "An idea I haven't started" }, { l: 'Launched in the last year' }, { l: 'An established business that is growing' }] },
        { id: 'kind', label: 'Type of business', q: 'What kind of business is it?', why: 'Costs, risks and sections differ by type.',
          options: [{ l: 'A service business' }, { l: 'Products or retail' }, { l: 'Online or software' }, { l: 'Food or hospitality' }, { l: 'A nonprofit or community project' }] },
        { id: 'reader', label: 'Who will read it', q: 'Who is the plan for?', why: 'A banker wants repayment ability; an investor wants growth. The reader sets the emphasis.',
          options: [{ l: 'A bank or lender' }, { l: 'Investors' }, { l: 'A grant panel or competition' }, { l: 'Just me, to think it through' }, { l: 'A partner or co-founder' }] },
        { id: 'funding', label: 'Funding sought', q: 'How much money are you raising?', why: 'The size of the ask decides how much detail the financials need.',
          options: [{ l: 'None; self-funded' }, { l: 'Under $50,000' }, { l: '$50,000 to $500,000' }, { l: 'Over $500,000' }] },
        { id: 'focus', label: 'Sections to go deep on', q: 'Which parts need the most work?', multi: true, why: 'Points the effort where your thinking is weakest.',
          options: [{ l: 'Market and competitors' }, { l: 'Pricing and revenue' }, { l: 'Marketing' }, { l: 'Operations and staffing' }, { l: 'Financial projections' }, { l: 'Risks' }] },
        { id: 'length', label: 'Length', q: 'How long should it be?', why: 'A one-page summary and a full plan are different jobs.',
          options: [{ l: 'A one-page summary' }, { l: 'A 5 to 10 page plan' }, { l: 'A full plan with financial tables' }] }
      ],
      pitfalls: [
        'Do not make up market sizes, statistics or competitors. Tell me where to find real figures, or label estimates clearly as assumptions.',
        'Show the math behind every financial number.',
        'Be honest about risks and weak points instead of only selling the idea.',
        'Avoid buzzwords; write so a busy reader can skim it.',
        'Ask for my real costs and prices before you project anything.'
      ],
      deliverable: 'The plan with clear headings and an executive summary first, with every assumption listed in one place at the end.'
    },
    {
      id: 'trip',
      title: 'Plan a trip',
      naive: 'Plan a trip for me.',
      blurb: 'A realistic day-by-day plan grouped by area, with what to book ahead.',
      role: 'an experienced travel planner who builds realistic, well-paced itineraries',
      goal: 'Help me plan a trip.',
      questions: [
        { id: 'where', label: 'Destination', q: 'Do you know where you are going?', why: 'Without a place the AI can only give generic advice.',
          options: [{ l: "Yes, I'll name it", t: 'yes: [city or region], from [starting city]' }, { l: 'The region, not the city', t: 'I know the region ([region]) but not the city' }, { l: "I'm open; help me choose", t: 'I am open to ideas; suggest three destinations that fit everything else here' }] },
        { id: 'length', label: 'Length', q: 'How long is the trip?', why: 'Sets how much fits without rushing.',
          options: [{ l: 'A weekend' }, { l: '4 to 6 days' }, { l: '1 to 2 weeks' }, { l: 'More than 2 weeks' }] },
        { id: 'who', label: 'Who is going', q: "Who's going?", why: 'Kids, couples and groups need very different plans.',
          options: [{ l: 'Just me' }, { l: 'A couple' }, { l: 'A family with kids' }, { l: 'A group of friends' }, { l: 'A work trip' }] },
        { id: 'budget', label: 'Budget', q: "What's the budget level?", why: 'Hotels, food and activities all follow from the budget.',
          options: [{ l: 'Tight budget' }, { l: 'Mid-range' }, { l: 'Comfortable' }, { l: 'Luxury' }] },
        { id: 'pace', label: 'Pace', q: 'What pace do you like?', why: 'The most common complaint about AI itineraries is that they are too packed.',
          options: [{ l: 'Relaxed: a few things a day' }, { l: 'Balanced' }, { l: 'Packed: see as much as possible' }] },
        { id: 'interests', label: 'Interests', q: 'What do you enjoy?', multi: true, why: 'Picks the activities that are actually worth your time.',
          options: [{ l: 'Food and restaurants' }, { l: 'History and museums' }, { l: 'Outdoors and hiking' }, { l: 'Beaches' }, { l: 'Nightlife' }, { l: 'Shopping' }, { l: 'Local culture and events' }] },
        { id: 'transport', label: 'Getting around', q: 'How will you get around?', why: 'Decides how far apart each day\'s stops can be.',
          options: [{ l: 'Walking and public transit' }, { l: 'A rental car' }, { l: 'Taxis and rideshare' }] }
      ],
      pitfalls: [
        'Do not state opening hours, prices or timetables as fact. Tell me which ones to check, because they change.',
        'Group each day\'s stops by neighborhood so I am not crossing town and back.',
        'Leave real time for travel, meals and rest.',
        'Flag anything that needs booking in advance.',
        'Do not recommend places you are not confident exist.'
      ],
      deliverable: 'A day-by-day plan (morning, afternoon, evening), a rough daily budget, and a list of things to book ahead.'
    },
    {
      id: 'email',
      title: 'Write an important email',
      naive: 'Write an email to my boss.',
      blurb: 'A clear email that gets the reply or action you need.',
      role: 'a communications expert who writes clear, effective professional emails',
      goal: 'Help me write an email.',
      questions: [
        { id: 'kind', label: 'Kind of email', q: 'What kind of email is it?', why: 'Each kind has a different structure that works.',
          options: [{ l: 'Asking for something' }, { l: 'Following up after no reply' }, { l: 'Delivering bad news' }, { l: 'Introducing myself to someone new' }, { l: 'Thanking someone' }, { l: 'Handling a complaint' }] },
        { id: 'to', label: 'Recipient', q: 'Who is it to?', why: 'The relationship sets how formal and how direct to be.',
          options: [{ l: 'My manager or someone senior' }, { l: 'A colleague' }, { l: 'A client or customer' }, { l: "Someone I've never met" }, { l: "A company's support team" }] },
        { id: 'outcome', label: 'What should happen next', q: 'What should happen after they read it?', why: 'An email written backward from the outcome gets that outcome more often.',
          options: [{ l: 'They reply with an answer' }, { l: 'They agree to a meeting' }, { l: 'They take a specific action' }, { l: 'The tension drops and they feel heard' }] },
        { id: 'tone', label: 'Tone', q: 'What tone?', why: 'Tone is the thing people most often rewrite in AI drafts.',
          options: [{ l: 'Formal' }, { l: 'Friendly and professional' }, { l: 'Brief and direct' }, { l: 'Warm and apologetic' }, { l: 'Firm' }] },
        { id: 'length', label: 'Length', q: 'How long?', why: 'Short emails get read; long ones need a reason.',
          options: [{ l: 'Two or three sentences' }, { l: 'One short paragraph' }, { l: 'Several paragraphs with detail' }] },
        { id: 'facts', label: 'The facts', q: 'Will you give the key facts?', why: 'The AI writes the words; only you know the facts.',
          options: [{ l: "Yes, I'll add them", t: 'yes: [who, what, when, and anything they already know]' }, { l: "I'll paste the email I'm replying to", t: 'I am replying to this email: [paste it here]' }] }
      ],
      pitfalls: [
        'Put the main point or request in the first two sentences.',
        'Make the ask specific, with a date if there is a deadline.',
        'Cut filler such as "I hope this email finds you well" and "just wanted to".',
        'Do not over-apologize or sound passive-aggressive.',
        'Do not invent details. Use [brackets] wherever I need to fill something in.'
      ],
      deliverable: 'A subject line and the email, ready to send, plus one shorter version.'
    },
    {
      id: 'learn',
      title: 'Learn a new topic',
      naive: 'Teach me about this topic.',
      blurb: 'A tutor that starts at your level and checks you understood.',
      role: 'a patient expert teacher who adapts to the learner\'s level',
      goal: 'Teach me a new topic: [name the topic].',
      questions: [
        { id: 'level', label: 'My level', q: 'How much do you know already?', why: 'Starting at the right level is the biggest factor in a good explanation.',
          options: [{ l: 'Complete beginner' }, { l: 'I know the basics' }, { l: 'Intermediate; filling gaps' }, { l: 'Advanced' }] },
        { id: 'reason', label: 'Why I am learning', q: 'Why are you learning it?', why: 'An exam and a work project need different depth and examples.',
          options: [{ l: 'For a class or exam' }, { l: 'For my job' }, { l: 'For a personal project' }, { l: 'Curiosity' }] },
        { id: 'style', label: 'How I learn best', q: 'What helps you learn?', multi: true, why: 'Matches the explanation to how you take things in.',
          options: [{ l: 'Simple explanations with analogies' }, { l: 'Worked examples' }, { l: 'Practice questions' }, { l: 'Diagrams described in words' }, { l: 'A step-by-step plan' }] },
        { id: 'time', label: 'Time available', q: 'How much time do you have?', why: 'Decides whether this is one lesson or a course.',
          options: [{ l: 'One sitting' }, { l: 'About a week' }, { l: 'A month or more' }] },
        { id: 'check', label: 'Checking understanding', q: 'How should it check you understood?', why: 'Checking catches confusion before it builds on itself.',
          options: [{ l: 'Quiz me after each part' }, { l: 'Ask me to explain it back' }, { l: 'Give me a small project' }, { l: 'No checks; just teach' }] }
      ],
      pitfalls: [
        'Do not explain everything at once. Teach in small steps and check in with me.',
        'Define jargon the first time you use it.',
        'Say clearly when something is debated or when you are unsure. Never make up sources or quotes.',
        'Connect new ideas to what I already know.',
        'Correct my mistakes directly but kindly.'
      ],
      deliverable: 'A short learning plan first, then the first lesson, ending with a question that checks my understanding.'
    },
    {
      id: 'social',
      title: 'Create social media posts',
      naive: 'Write some social media posts.',
      blurb: 'Posts written for each platform, with a hook and one clear ask.',
      role: 'a social media strategist who grows small brands without paid ads',
      goal: 'Help me create social media content for [name of the business, brand or cause].',
      questions: [
        { id: 'platforms', label: 'Platforms', q: 'Which platforms?', multi: true, why: 'Each platform has its own length, format and audience.',
          options: [{ l: 'Instagram' }, { l: 'LinkedIn' }, { l: 'TikTok' }, { l: 'Facebook' }, { l: 'X' }, { l: 'YouTube' }] },
        { id: 'who', label: 'Account type', q: 'Whose account is it?', why: 'A business, a person and a cause speak very differently.',
          options: [{ l: 'A small business' }, { l: 'My personal brand' }, { l: 'A nonprofit or community group' }, { l: 'A creator or artist' }] },
        { id: 'aim', label: 'Main goal', q: "What's the main goal?", why: 'The goal decides the call to action in every post.',
          options: [{ l: 'More followers' }, { l: 'More customers or sales' }, { l: 'More comments and shares' }, { l: 'Promote an event or launch' }] },
        { id: 'amount', label: 'How much content', q: 'How much do you need?', why: 'One post and a month\'s calendar are planned differently.',
          options: [{ l: 'A single post' }, { l: 'A week of posts' }, { l: 'A month content calendar' }] },
        { id: 'voice', label: 'Voice', q: 'What voice?', why: 'A consistent voice is what makes posts recognizable.',
          options: [{ l: 'Professional and helpful' }, { l: 'Fun and casual' }, { l: 'Inspiring' }, { l: 'Educational' }, { l: 'Bold' }] }
      ],
      pitfalls: [
        'Write for each platform\'s format and length instead of pasting one post everywhere.',
        'Open every post with a hook in the first line.',
        'Do not invent statistics, reviews or customer quotes.',
        'Use a few relevant hashtags, not a wall of them.',
        'Give every post one clear call to action.'
      ],
      deliverable: 'Ready-to-post captions, each with an idea for the image or video and a suggested day to post.'
    }
  ];

  var LIBRARY = { version: '2026-12-18', startQuestion: START_QUESTION, tasks: TASKS };

  if (typeof module !== 'undefined' && module.exports) module.exports = LIBRARY;
  else root.PROMPT_LIBRARY = LIBRARY;
})(typeof window !== 'undefined' ? window : this);
