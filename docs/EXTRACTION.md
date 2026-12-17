# Brain-dump extraction

Every part of `docs/private/brain-dump.txt`, in order, classified as one of:

- **Req** — what the app must do (→ an ID in `SPEC.md`)
- **Seed** — data to preload (→ a file in `seed/`)
- **Method** — a technique turned into a feature or playbook card
- **Context** — explains *why*; shapes design, isn't a feature

Personal details are summarised here, not quoted. The full text lives in the git-ignored private seed files.

## 1. Walkthrough

| # | What the dump says (summarised) | Kind | Became |
|---|---|---|---|
| 1 | New year; a new life phase (student → employee); finds starting hard and forgets things; needs one place for everything | Context + Req | Start-friendly design principles; R-01 |
| 2 | Track from water to savings; see how short-term goals feed long-term ones; "say 500 books a year"; log things to learn so they don't slip | Req + Seed | T-01, G-02, L-01, L-03 · reading target seeded as **24** (500 read as an example — `DECISIONS.md` D-022) |
| 3 | Use the material I've downloaded; discuss the structure first; phone and laptop | Req | R-02; Phase 0 exists for this |
| 4 | Skills: prompt engineering, forward deployed engineering, negotiation, financial literacy ("Master financial literacy in 54 minutes"), stock market | Seed | `library.json` → Skills to learn |
| 5 | Start running; going out daily must be mandatory; walk → jog → run; keeps forgetting the habit | Seed + Req | Habit `movement-30`, program `walk-jog-run`, reminder (U-07) |
| 6 | Day sections (physical, diet, job search, study…); job search: 5 applications/day Mon–Fri on company sites, tailored resume each time, 20 min upskilling, 30 min movement, Sunday reset, list companies for the week | Seed + Req | `areas.json` sections; habits `applications-5`, `upskill-20`, `movement-30`, `sunday-reset`; RT-01, RT-02 |
| 7 | LeetCode | Seed | Habit `leetcode`, program `leetcode-ladder`, goal topic DSA |
| 8 | Vision board before New Year | Req | PL-01, early slice |
| 9 | Hard to go from idle to work; Pomodoro; 50-40-30-20-10 (≈2.5 h) because I walk away | Method | F-01; `timers.json`; playbook cards |
| 10 | Many projects to build, forgotten because they aren't visible | Req | L-01 type "project idea"; goal node "Portfolio projects" |
| 11 | Become articulate; pen between the lips + random topic; helps group discussions | Method | S-01 speaking drill; habit `speaking-drill`; goal "Become articulate" |
| 12 | Wants to do better in interviews and placements | Context | Interview-prep subtree in the goal seed |
| 13 | Saves habits/schedules/trackers online, then forgets them | Req | R-01, I-01 inbox, R-04 |
| 14 | Mustn't be hardcoded; mustn't depend on a premium subscription to change | Req | R-04, R-06 |
| 15 | Very, very efficient | Req | R-07 |
| 16 | Wants motivational quotes in sight; the 10 numbered quotes | Seed + Req | `quotes.json` (10 hard truths); C-01 |
| 17 | Loves learning but forgets; Instagram is the main time sink | Context + Req | U-09 anti-scroll; widget as a constant reminder |
| 18 | Random skills when bored: Morse code, Braille, formerly-known-as, conversation starters, where things are from, look smart, real reasons behind things | Seed | `library.json` → Random skills (last three tagged "interview") |
| 19 | Rabbit holes; 5 campaigns to think like a creative director by 2027 | Seed | `library.json` → Creative director (Dove/Heinz transcription fixes noted) |
| 20 | Daily tech updates; management, business strategy, economics; track what and how much I've learned | Seed + Req | Habit `tech-updates`; Skills items; L-02 "What I learned" |
| 21 | 13 things to write down before the year ends | Seed | `journal_templates.json` → `year-end-13` |
| 22 | Routine: brushing, walking, protein, fiber, iron; iron absorption timing (empty stomach, away from tea/coffee) | Seed + Req | Habits and metrics; HG-02 iron window (user-set, no advice) |
| 23 | Win tomorrow tonight; notice envy; make good habits easier (phone away, food in the house, clothes out); raise your standards; just start | Method + Seed | Templates `win-tomorrow-tonight`, `envy-reflection`; J-02; habit `setup-tomorrow`; playbook cards; mantras |
| 24 | Used to read a lot; stopped because of scrolling | Context + Seed | Habit `read`, program `reading-ramp` |
| 25 | Drink a lot of water and track it | Seed | Metric `water` (3 L, +250 quick add) |
| 26 | Ikigai: 4 circles, named overlaps | Method | PL-02; `planning.json` (empty, yours to answer) |
| 27 | Mandala 9×9 with the "my best self" example and the Sleep block | Method + Seed | PL-03; `planning.json` example |
| 28 | 10 habits to get things done: 5-minute rule, temptation bundling, terrible first draft, body doubling (Focusmate), time-lapse, fake deadline, if-then, Raymond Chandler, third person, bet money | Method | Playbook cards; 5-minute and Chandler timers; habit fields `cue` and `temptationBundle` |
| 29 | Law of 100; take the risk; enjoy the process; face a bad day with a good attitude | Method + Seed | H-07 Law-of-100 counter; mantras |
| 30 | Long-term → short-term → habits nest; finishing one concept should move the job goal's bar; wants to see it | Req | G-01 to G-05 |
| 31 | Wants productive hobbies; anti-scroll attempts feel forced and relapse | Context | Anti-scroll offers enjoyable alternatives rather than blocking |
| 32 | Fix sleep schedule; more gratitude | Seed | Habits `sleep-early`, `gratitude`; metric `sleep` |
| 33 | YouTube links and topics; Tamil Nadu mysteries; Indian financial scams | Seed | `library.json` (6 links, 13 mystery topics, 9 Tamil Nadu items, 8 scams) |
| 34 | Substack/Medium links and three titles without links | Seed | `library.json` → Reads (11 links, 3 title-only; one title is cut off) |
| 35 | "Do you need it?" purchase flowchart | Method + Seed | M-08; `decision_trees.json` |
| 36 | Link to a Notion "Books" page | Seed | Imported through the Notion connector: 109 books in 15 genres → `seed/private/books.json` |
| 37 | Fixing attention span in 2 weeks: no phone 30 min after waking, max 3 h/day, none 20 min before study, sit in boredom | Seed | Program `attention-reset` with 4 habits; metric `screen-time` |
| 38 | Confident-speaking videos (4) | Seed | `library.json` → Confident speaking |
| 39 | Study techniques: active recall, spaced repetition, teach someone; eat the frog | Method | L-02, L-05; playbook cards; frog flag on Top 3 (J-02) |
| 40 | Affirmations (10) and "the courage arrives with the action" | Seed | `quotes.json` |
| 41 | Problem-list method and the full nested list (health, sleep, fitness, mental health, focus, phone, learning, communication, career, finance, home, relationships, lifestyle, hobbies, core development) | Method + Seed | G-06; `seed/private/problem_tree.json` (220 items, private) |
| 42 | Earlier journal-widget prompt: page look, one/two-sided, flip pages, habit grid, sleep chart, affirmations, journal, gratitude, to-do, today's plan, sticky bookmarks, fixed pages then dated pages | Req | W-01 to W-06, J-03; `widget_pages.json` |
| 43 | Finance: income, percentage buckets, unused share goes to savings/investing, a bucket you don't need (housing) gets invested instead; SIP, mutual funds, early retirement | Req + Seed | M-01 to M-07; `finance.json` (housing rerouted to investing) |
| 44 | Resources should be linked so starting is easy; once started, it's easier to continue | Req | Every habit can launch something (timer, journal, Surprise me); L-04 |

Nothing was dropped. Four things need you:

- the **flight-tracker method** (named in the problem list, not described) is a placeholder playbook card for you to fill in;
- **"paranormalthe multiverse"** was split into two topics;
- the **Arundhati Roy** title is cut off;
- **YouTube and Substack titles** are placeholders, because nothing was fetched.

## 2. Seed preview

| File | Tracked in git | Count | Sample |
|---|---|---|---|
| `seed/areas.json` | yes | 9 areas, 8 sections | Health (private), Career, Finance (private)… |
| `seed/quotes.json` | yes | 32 (10 hard truths, 12 mantras, 10 affirmations) | "Life rewards action, not potential or intelligence." |
| `seed/playbook.json` | yes | 32 cards | 5-minute rule → starts the 5-minute timer |
| `seed/timers.json` | yes | 4 sequences | 50-40-30-20-10 = 150 min work |
| `seed/journal_templates.json` | yes | 7 templates (13 year-end prompts) | Win tomorrow tonight → feeds tomorrow's Top 3 |
| `seed/library.json` | yes | 6 empty starter collections | Books, Skills to learn, Rabbit holes… |
| `seed/decision_trees.json` | yes | 1 tree, 5 questions, 4 outcomes | "Did you need it yesterday?" → wait 30 days |
| `seed/finance.json` | yes | 10 buckets (sum 100 %) | Housing 20 %, Investing 20 %… |
| `seed/widget_pages.json` | yes | 7 pages | Habit grid picks your first habits automatically |
| `seed/private/library.json` | **no** | 78 items in 11 collections | Dove — Real Beauty Sketches (2013) |
| `seed/private/overrides.json` | **no** | Your changes to the starter kit | Housing → not applicable → investing; your 6 widget-grid habits; flight-tracker card |
| `seed/private/habits.json` | **no** | 27 habits, 17 metrics, 5 routines, 4 programs, 8 reminders (all off) | Tailored job applications: 5/day Mon–Fri, minimum 1 |
| `seed/private/goals.json` | **no** | 92 nodes | Get a Data Engineer job → Interview prep → SQL → Window functions |
| `seed/private/problem_tree.json` | **no** | 220 items | Sleep → Improve morning routine → Get sunlight (fix) |
| `seed/private/planning.json` | **no** | Mandala example, empty Ikigai, empty vision board | Sleep: dark room, red filter, cold room… |
| `seed/private/books.json` | **no** | 109 books in 15 genres (from Notion) | Atomic Habits · Self Help / Productivity |

The 300+ speaking-drill topics aren't in the brain dump. They'll be written as `seed/speaking_topics.json` in Phase 4.

A validation script confirmed every cross-reference resolves (habits ↔ goals, routines, programs, widget columns, timer and template actions).

Values I filled in where the dump was silent — all editable:

- minimum versions for each habit;
- default times (bed by 23:00, reminders, all off);
- the Data Engineer interview syllabus (SQL, PySpark, DSA, fundamentals, behavioral);
- the program stages;
- the 10-bucket split.
