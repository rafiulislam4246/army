# Role catalogue

**How to use this (15 lines)**

1. Rafiul Islam is the human CEO. He sits at the root of every chart and is never spawned. There is no `ceo` agent.
2. The highest agent is the commander, which reports to him. Section 3 argues it is a chief of staff, not a COO.
3. Sections 5 to 18 are the catalogue: 14 functions, 97 designations. Draw from it, do not run it all.
4. Each row gives the department, who it reports to, what it is accountable for, its deliverable, the one question it answers, and who verifies it.
5. A row with no deliverable is not in here. If you invent a role and cannot name its artifact, do not add it.
6. Column `Scale` is the triage: **LB** load-bearing (the work fails without it), **Lux** luxury at small scale, **N/T** does not translate to an agent (section 20).
7. Column `Source` says where the designation comes from. `SOC` codes are O\*NET/BLS. `SYN` is my own synthesis, labelled as such.
8. Pick the roster from section 22 (project archetypes), not from this catalogue directly. Each archetype gives a minimum and a fuller roster with headcount.
9. The hard ceiling is about 8 concurrent agents. Section 19 maps the span research onto that number and gives the per-manager limits.
10. The interdependence of the work, not its volume, sets one manager's span. Four interdependent reports cost more than six independent ones.
11. Section 21 is the verifier/verified table. The rule holds: a verifier never reports to the agent whose work it checks.
12. Section 23 is the cost role. It needs a baseline and token telemetry as input or it degenerates into a meter reader.
13. Section 24 compares our six hard gates against a real reserved-powers schedule and lists what ours is missing.
14. Section 25 says what reaches Rafiul daily, weekly and by exception, with the exception threshold stated as a number.
15. Section 26 is rooms versus departments, half a page, for a later module.

---

## 1. What this is grounded in

| Source | What it is | Strength | Used for |
|---|---|---|---|
| [2018 SOC major groups, BLS](https://www.bls.gov/soc/2018/major_groups.htm) | 23 major occupational groups, US federal standard | Primary | The top-level split of work |
| [O\*NET Online job families 11, 13, 15, 23, 27, 41, 43](https://www.onetonline.org/find/family?f=11) | Occupation codes, titles, descriptions, task lists | Primary | Every designation marked `SOC` |
| [O\*NET 31.1 database, job titles file](https://www.onetcenter.org/database.html) and the [ESCO v1.2.0 occupation search](https://esco.ec.europa.eu/en/classification/occupation_main), both read 30 December 2026 | 54,295 job titles mapped to O\*NET-SOC codes; EU occupation codes, descriptions and alternative labels | Primary | Rows 33, 49, 50 and 75: which titles have a code, and which have none |
| [ESCO occupations pillar](https://esco.ec.europa.eu/en/classification/occupation_main) | EU classification, ISCO-08 as its backbone, levels 1 to 4 from ISCO, ESCO occupations at level 5 and below | Primary | Cross-check that the manager / professional / technician / clerk layering is not a US artifact |
| [Mintzberg, "Structure in 5's", *Management Science* 26(3), 1980](https://pubsonline.informs.org/doi/fpi/10.1287/mnsc.26.3.322); [Open University one-minute guide](https://www.open.edu/openlearn/money-business/business-strategy-studies/what-are-mintzbergs-five-components-organisation-the-one-minute-guide) | Five parts of the organisation, five coordinating mechanisms, five configurations | Primary journal article, secondary for the summary text (the scanned PDF would not extract) | Section 2 |
| [Galbraith Star Model](https://umbrex.com/resources/frameworks/organization-frameworks/galbraith-star-model/) | Strategy, structure, processes, rewards, people must align | Secondary. Galbraith's own slides are copyright and the book *Designing Organizations* is the primary text, which I did not open | Section 2 caveat on structure alone |
| [Nickols, "The Span of Control and the Formulas of V.A. Graicunas"](https://www.nickols.us/graicunas.pdf) | Graicunas 1933 formulas, relationship table, maximum/minimum cases | Secondary, reproducing a 1933 primary | Section 19 |
| [Span of control, Wikipedia](https://en.wikipedia.org/wiki/Span_of_control) | Factor list, Davis 1951, Jaques 1998, Mackenzie 1978 | Tertiary. Used only for the citation trail, not as authority | Section 19 |
| [HBS Working Knowledge, "Crowded at the Top"](https://www.library.hbs.edu/working-knowledge/crowded-at-the-top-the-rise-of-the-functional-manager) on Rajan & Wulf, Guadalupe/Li/Wulf | CEO direct reports, ~300 Fortune 500 firms | Secondary summary of primary research | Section 3 |
| [Rajan & Wulf, "The Flattening Firm", NBER w9633](https://nber.org/papers/w9633) | Removal of the COO layer accounts for a significant part, but not all, of the rise in CEO reports | Primary working paper | Section 3 |
| [Lawrence & Lorsch, *Organization and Environment*, 1967](https://search.worldcat.org/oclc/229592) | Differentiation rises with subenvironment uncertainty; differentiation and integration trade off | Primary book, accessed via bibliographic record and secondary summary only | Section 19 on uncertainty |
| [IIA, *The IIA's Three Lines Model*, July 2020](https://www.theiia.org/globalassets/documents/resources/the-iias-three-lines-model-an-update-of-the-three-lines-of-defense-july-2020/three-lines-model-updated-english.pdf) | Six principles; first, second and third line roles; internal audit independence | Primary, text extracted and quoted | Section 21 |
| [CGI UK&I, *Schedule of Matters Reserved and Scheme of Delegation*](https://cgi.org.uk/media/b5fb3032/schedule-of-matters.pdf) | A real reserved-powers list with real thresholds | Primary | Section 24 |
| [PRINCE2 wiki, Manage by Exception](https://prince2.wiki/Manage_by_exception) | Tolerance, exception reports, time-driven versus event-driven reporting | Secondary training wiki. The AXELOS manual is the authority and I did not open it | Section 25 |
| [PMI, "EVM: From Data Analysis to Executive Action"](https://www.pmi.org/learning/library/evm-data-analysis-executive-action-8520) | CV, CPI, SPI; the 10% threshold band and the argument for 5% | Primary PMI library article | Section 23, 25 |
| [McKinsey, spans of control](https://www.mckinsey.com/capabilities/people-and-organizational-performance/our-insights/how-to-identify-the-right-spans-of-control-for-your-organization) | Manager archetypes with span ranges | **Weak.** The page refused automated fetch twice. I have the archetype names and ranges only from search snippets, and two versions of the article disagree on the supervisor range | Section 19, flagged inline |
| [Gallup, span of control](https://www.gallup.com/workplace/700718/span-control-optimal-team-size.aspx) | Meta-analysis of more than 200,000 manager-led teams | Weak for our purpose. Practitioner, and about engagement, not throughput | Section 19, flagged inline |

Everything not traceable to a row above is marked `SYN` and is mine.

---

## 2. The frame, and what it says about our five shapes

Mintzberg's five parts are the cleanest existing map onto what `ORG-PATTERNS.md` already does. From the 1980 *Management Science* typology and the Open University summary:

| Mintzberg part | Definition | Our equivalent today |
|---|---|---|
| Strategic apex | Top general managers; ensures the organisation pursues its mission and manages its relationship with its environment | Rafiul (human) |
| Middle line | Managers in a direct line of formal authority between the apex and the operating core; turns the apex's objectives into operational plans | `manager`, `th-*` |
| Operating core | The people who do the basic work of producing the product or delivering the service | `staff-*` |
| Technostructure | Analysts who standardise the work, set output criteria such as quality standards, and ensure the right skills | `qa-*`, plus everything in section 21 |
| Support staff | Administrative units serving the organisation itself: legal counsel, public relations, mailroom, cafeteria | Mostly does not translate (section 20) |

Two things fall out of this.

**Our technostructure is one role deep.** Mintzberg's technostructure is a whole part of the organisation. Ours is a single `qa` line that appears only in pattern 4. Section 21 is the fix: real companies run many verifier roles, most of them outside engineering.

**Our support staff is nearly empty, and that is mostly correct.** Mintzberg's examples are the mailroom and the cafeteria. An agent on a laptop has no mail and no lunch. Section 20 works through which parts of support staff survive.

One caveat from Galbraith's Star Model: structure is only one of five design points (strategy, structure, processes, rewards, people), and Galbraith's argument is that leaders change structure and leave the other four alone, which produces limited behaviour change. The lesson for us: adding roles to the chart does nothing on its own. `PROTOCOL.md` is our processes point, and it is doing most of the work. A role added here without a corresponding protocol clause will not change behaviour.

ESCO is a useful cross-check rather than a source of designations: it uses ISCO-08 for its top four levels, and ISCO's major groups separate **1 Managers**, **2 Professionals**, **3 Technicians and associate professionals** and **4 Clerical support workers**. The same four-tier split appears in SOC as the 11-xxxx / 13-xxxx and 15-xxxx / 43-xxxx groups. Two independent classifications agreeing that leadership, professional, technical and clerical are distinct tiers is the strongest evidence in this document that the leadership / IC / support layering in the tables below is real and not a convention I imported.

---

## 3. What sits directly under a human CEO

**The framework answer.** Mintzberg: the layer below the strategic apex is the middle line, managers "who sit in a direct line of formal authority between the people of the strategic apex and of the operating core". He does not name a COO.

**The empirical answer.** Rajan and Wulf, with data from roughly 300 large American firms focused on 1986 to 1999, and the follow-up by Guadalupe, Li and Wulf, find that the layer immediately below the CEO is an **executive team of functional heads**, and that it roughly doubled: an average of 5 direct reports in 1986 to an average of 10 by the mid-2000s. The growth was almost entirely functional, not general: functional managers reporting to the CEO rose from 3.1 in the late 1980s to 6.7 in the mid-2000s, while general managers rose from 1.6 in 1986 to 2.9 in 2008. Rajan and Wulf state that "the elimination of the intermediate position of chief operating officer accounts for a significant part, but certainly not all, of the increase in CEO reports".

**How many functions one chief executive can hold directly.** The honest answer is that no source I found gives a trigger number, and I will not invent one. What the research gives is a before-and-after: CEO span averaged about 5 when the COO layer was common, and about 10 after it was widely removed. `SYN`: read as a design rule, that says a CEO holds roughly 5 functions directly when an integrator sits beneath, and roughly 10 when they absorb the integration themselves. The COO layer is the thing that disappears when a CEO decides to hold more directly, and it returns when the functions become interdependent enough that cross-coordination (section 19, Graicunas's cross and group relationships) exceeds what the apex can hold.

**COO versus chief of staff.** The distinction in the practitioner literature, which is the weakest material in this document and should be treated as such, is that a COO's goal is making the business as a whole more effective, while a chief of staff's goal is expanding one executive's capacity, reporting to the chief executive and mediating their relationship with the rest of the leadership team.

**Verdict on `commander`.** It is a chief of staff. Not a COO. Four reasons, all from `PROTOCOL.md` as it stands:

- It holds no function of its own. A COO owns operations as a function; the commander owns none.
- It has no delegated authority. Every item in section 6 of the protocol goes to Rafiul with his typed approval. A COO by definition holds operating authority delegated from the CEO.
- It exists to expand his capacity. The protocol says it is "Rafiul's single point of contact" and that it "polls gates, routes inbox items, and keeps ETAs honest".
- It mediates between him and the function heads. That is the chief of staff description almost word for word.

`SYN`: rename it **Chief of Staff** in the catalogue and in anything Rafiul reads. Keep `commander` as the CLI identifier if renaming the id is expensive; a two-name role is cheaper than a wrong name. Do **not** introduce a separate COO agent. Adding one would give it the operating authority the protocol deliberately withholds, and it would sit between Rafiul and the chief of staff doing nothing the chief of staff is not already doing.

---

## 4. Reading the tables

`Reports to` is the usual line in a real company of moderate size. In a run, collapse it: anything whose manager is absent reports to the next present level up, and ultimately to the chief of staff.

`Verified by` names the role in section 21 that checks this one. `Owner` means the human. `(none)` means real companies do not independently verify it, which is itself worth knowing.

`Scale`: **LB** load-bearing, **Lux** luxury at small scale, **N/T** does not translate to an agent (see section 20).

`Source`: a SOC code, or `SYN` for synthesis. Where a job title in common use has no clean SOC code, the row says so. That is a finding, not an omission.

---

## 5. Executive

| # | Designation | Reports to | Accountable for | Deliverable | The one question it exists to answer | Verified by | Scale | Source |
|---|---|---|---|---|---|---|---|---|
| 1 | Owner / Chief Executive (**human: Rafiul Islam**) | nobody | Direction, and every reserved power in section 24 | Approved plan, approved budget, typed approvals | "Is this the work I want done, at this cost?" | (none) | LB | SOC 11-1011.00 |
| 2 | Chief of Staff (`commander`) | Owner | Sequencing, gate routing, honest ETAs, single point of contact | Run plan, daily brief, gate queue, final run report | "What is happening right now, and what needs you?" | Owner | LB | `SYN` + chief-of-staff practitioner literature |
| 3 | Delivery Manager (`manager`) | Chief of Staff | Ordering across workstreams, what blocks what, integration ownership | Task graph with dependencies and a named integration owner | "What has to land before what?" | Chief of Staff | LB at 5+ agents | SOC 13-1082.00 Project Management Specialists |
| 4 | Function Head (`th-*`) | Delivery Manager | One workstream's interface, and reruns of its staff's checks | Accepted workstream plus a verdict with its own evidence | "Does this workstream actually work?" | Delivery Manager | LB | SOC 11-9041.00 / 11-3021.00 |
| 5 | Chief Operating Officer | Owner | All operating functions under delegated authority | Operating plan and delegated decisions | "Who decides when the CEO is not in the room?" | Owner | **Lux** (argued against in section 3) | SOC 11-1021.00 (nearest) |

---

## 6. Finance and Accounting

| # | Designation | Reports to | Accountable for | Deliverable | The one question it exists to answer | Verified by | Scale | Source |
|---|---|---|---|---|---|---|---|---|
| 6 | Controller / Finance Lead | Owner | The integrity of the numbers, and co-approval above threshold | Signed-off cost statement, approval or refusal | "Are these numbers true, and is this spend allowed?" | Internal Auditor | LB | SOC 11-3031.01 Treasurers and Controllers |
| 7 | Project Accountant / Cost Controller | Controller | One project's actual cost against its baseline | Burn rate, cost variance, forecast at completion, variance analysis | "What has this project cost so far, and where does it end?" | Controller | LB (section 23) | SOC 13-2011.00 |
| 8 | Budget Analyst | Controller | Examining estimates for completeness, accuracy and conformance | Reviewed estimate with an approve/deny recommendation | "Is this estimate believable?" | Controller | LB | SOC 13-2031.00 |
| 9 | Cost Estimator | Project Accountant | The pre-work estimate | Estimate with assumptions and ranges | "What will this cost before we start?" | Budget Analyst | LB | SOC 13-1051.00 |
| 10 | Financial Analyst | Controller | Trend and scenario work on the numbers | Scenario model, trend note | "What happens to cost if this changes?" | Controller | Lux | SOC 13-2051.00 |
| 11 | Bookkeeping / Billing Clerk | Controller | Recording transactions correctly | Ledger entries, invoices | "Is every transaction recorded?" | Project Accountant | Lux | SOC 43-3031.00 / 43-3021.00 |
| 12 | Payroll and Timekeeping Clerk | Controller | Paying people correctly and on time | Payroll run | "Did everyone get paid correctly?" | Controller | **N/T** | SOC 43-3051.00 |

---

## 7. Sales

| # | Designation | Reports to | Accountable for | Deliverable | The one question it exists to answer | Verified by | Scale | Source |
|---|---|---|---|---|---|---|---|---|
| 13 | Sales Manager | Owner | The pipeline and the quota | Pipeline forecast, territory plan | "Will we hit the number?" | Owner | LB in a sales project | SOC 11-2022.00 |
| 14 | Account Executive / **Deal Closer** | Sales Manager | Moving one named opportunity to a signature | Proposal, negotiated terms, signed agreement | "Will this specific deal close, and on what terms?" | Legal review, then Owner signs | LB in a deal project, but see section 20 | SOC 41-3091.00 |
| 15 | Sales Engineer | Sales Manager | Technical truth in the sales conversation | Technical scoping note, feasibility answer | "Can we actually do what we are promising?" | Function Head | LB in a technical deal | SOC 41-9031.00 |
| 16 | Sales Development Rep / **Lead Acquisition** | Sales Manager | Finding and qualifying people who could buy | Qualified lead list with per-lead evidence | "Who is worth talking to, and why them?" | Sales Manager | LB in a lead-gen project | **No clean SOC code.** Nearest 41-3091.00; 41-9041.00 Telemarketers is a poor fit |
| 17 | Sales Operations / RevOps Analyst | Sales Manager | Pipeline data being true | Pipeline hygiene report, conversion rates by stage | "Do the pipeline numbers mean anything?" | Controller | Lux | SOC 13-1199.00 |
| 18 | Proposal / Bid Writer | Sales Manager | The written offer | Proposal document, bid response | "Does the written offer say what we will actually do?" | Editor, then Legal review | LB in a deal project | SOC 27-3042.00 Technical Writers |
| 19 | Order Clerk | Sales Operations | Turning an agreement into a fulfilled order | Order record | "Has what was sold been entered?" | Bookkeeping Clerk | **N/T** | SOC 43-4151.00 |

---

## 8. Marketing

| # | Designation | Reports to | Accountable for | Deliverable | The one question it exists to answer | Verified by | Scale | Source |
|---|---|---|---|---|---|---|---|---|
| 20 | **Marketing Manager** | Owner | Demand, positioning, and the marketing plan | Marketing plan with channels, messages and measures | "Who are we talking to, and what are we saying?" | Owner | LB in a launch or campaign | SOC 11-2021.00 |
| 21 | Advertising and Promotions Manager | Marketing Manager | Paid placement and promotional campaigns | Campaign plan and creative brief | "Where does the spend go?" | Controller (budget) + Owner (paid gate) | Lux, and gated | SOC 11-2011.00 |
| 22 | Market Research Analyst | Marketing Manager | Knowing what the market actually thinks | Research findings with sources | "What do we know, as opposed to assume?" | Marketing Manager | LB | SOC 13-1161.00 |
| 23 | Search Marketing Strategist | Marketing Manager | Organic and search visibility | Keyword and content map, technical SEO findings | "Will anyone find this?" | Marketing Manager | Lux | SOC 13-1161.01 |
| 24 | Content Writer | Marketing Manager | The words | Drafted piece against a brief | "Does this piece say the one thing it was briefed to say?" | **Editor** | LB in a content project | SOC 27-3043.00 |
| 25 | **Editor** | Marketing Manager (never the writer) | Judging the draft against the brief and the standard | Editorial verdict: accept, or named changes | "Is this good enough to publish, and why not?" | Marketing Manager | LB (classic verifier, section 21) | SOC 27-3041.00 |
| 26 | Proofreader / Copy Marker | Editor | Mechanical correctness | Marked-up copy | "Are there errors a reader will see?" | Editor | Lux | SOC 43-9081.00 |
| 27 | Public Relations Manager | Owner | What the outside world is told in the company's name | Press plan, approved statement | "What do we say publicly, and who said it was safe?" | Legal review + Owner | **N/T** as an actor; see section 20 | SOC 11-2032.00 |
| 28 | Public Relations Specialist | PR Manager | Drafting external communications | Draft statement, media list | "What would we say if asked?" | PR Manager, then Owner | Lux, draft-only | SOC 27-3031.00 |

---

## 9. Business Development

The honest finding first: **"business development manager" has no clean SOC code.** An O\*NET keyword search returns 849 occupations and the closest matches are 11-9199.10 Wind Energy Development Managers, 11-2021.00 Marketing Managers, 41-9031.00 Sales Engineers, 11-2011.00 Advertising and Promotions Managers and 11-1021.00 General and Operations Managers. Neither O\*NET nor SOC treats business development as a distinct occupation. That tells you something real: in occupational terms BD is a blend of sales, marketing and general management rather than a distinct body of work. The rows below are therefore more `SYN` than the other functions, and I am flagging that rather than dressing them in borrowed codes.

| # | Designation | Reports to | Accountable for | Deliverable | The one question it exists to answer | Verified by | Scale | Source |
|---|---|---|---|---|---|---|---|---|
| 29 | **Business Development Manager** | Owner | New routes to revenue that are not the existing sales motion | Opportunity thesis: market, partner or channel, with a go/no-go recommendation | "Where else could the money come from?" | Owner | Lux, LB only on a growth project | `SYN`. Nearest SOC 11-2022.00 / 11-9199.00 |
| 30 | Partnerships Lead | BD Manager | One named partnership from approach to agreement | Partnership brief and draft terms | "Is this partner worth the integration cost?" | Legal review, then Owner | Lux | `SYN` |
| 31 | Agent / Business Manager | BD Manager | Representing the principal's commercial interest | Negotiated engagement terms | "What is this worth and who else wants it?" | Owner | Lux | SOC 13-1011.00 |
| 32 | Market Entry Analyst | BD Manager | Whether a new market or territory is viable | Entry analysis with sizing, cost and risk | "Should we go there at all?" | BD Manager | LB on a growth project | SOC 13-1111.00 Management Analysts |
| 33 | Corporate Strategist / Strategic Planning Manager | Owner | Where the company competes and what it stops doing. How the work is done belongs to the Management Analyst | Strategy paper: the options, the one recommended, what it rules out, and the figure that would prove it wrong | "Where should we compete, and what do we give up to do it?" | Owner | Lux, LB only where the direction itself is the open question | **No clean SOC code.** ESCO 1213.2.2 strategic planning manager (alternative label "corporate strategist"). Nearest SOC 11-1011.00 / 13-1111.00 |

**Where row 33 stops.** The Corporate Strategist decides nothing: it puts a choice in front of the Owner. The Management Analyst (row 74) asks what is wasteful about how we work, which is SOC 13-1111.00, "conduct organizational studies and evaluations"; the strategist asks which work we should be in at all. The Business Development Manager (row 29) finds one new route to revenue, the Market Entry Analyst (row 32) sizes one territory, and the Search Marketing Strategist (row 23) is search only, although O\*NET files the bare title "Strategist" under that code. ESCO describes the job directly: strategic planning managers "create, together with a team of managers, the strategic plans of the company as a whole". It sits here and not in Executive because it holds no decision rights and no reports, and because its nearest neighbours are the rows above it. That placement is `SYN`.

---

## 10. Product

| # | Designation | Reports to | Accountable for | Deliverable | The one question it exists to answer | Verified by | Scale | Source |
|---|---|---|---|---|---|---|---|---|
| 34 | Head of Product | Owner | What gets built and in what order | Roadmap with a stated rationale per item | "Why this, before that?" | Owner | Lux at our scale | **No clean SOC code.** Nearest 11-2021.00 / 11-1021.00 |
| 35 | Product Manager | Head of Product | One product area's definition of done | Requirements with acceptance criteria | "How will we know this is finished?" | Function Head | LB on a build | **No clean SOC code.** Nearest 13-1082.00 |
| 36 | Systems Analyst / Product Owner | Product Manager | Translating intent into something buildable | Specification, data and flow model | "What exactly are we asking engineering to build?" | Function Head | LB on a build | SOC 15-1211.00 |
| 37 | Technical Writer | Head of Product | The documentation a user or operator needs | User guide, API reference, runbook | "Can someone else use this without us?" | Editor | LB on anything handed over | SOC 27-3042.00 |
| 38 | User Researcher | Product Manager | Evidence about real use | Research findings tied to specific decisions | "Do people actually do what we assumed?" | Product Manager | Lux | SOC 13-1161.00 |

---

## 11. Engineering

| # | Designation | Reports to | Accountable for | Deliverable | The one question it exists to answer | Verified by | Scale | Source |
|---|---|---|---|---|---|---|---|---|
| 39 | Engineering Manager | Delivery Manager | Delivery of the technical work and the quality of its verification | Delivered, verified increment plus verdicts with evidence | "Is it built, and did someone rerun the checks?" | Delivery Manager | LB | SOC 11-9041.00 / 11-3021.00 |
| 40 | Architect / Technical Head (`th-build`) | Engineering Manager | The interfaces between pieces | Architecture note and the agreed interface | "Will these pieces fit together?" | Engineering Manager | LB | SOC 15-1299.08 |
| 41 | Software Developer (`staff-*`) | Technical Head | One piece of the build | Working code plus the command that proves it | "Does my piece do what it is supposed to?" | Technical Head, then QA | LB | SOC 15-1252.00 |
| 42 | Web Developer | Technical Head | The delivered front end | Working pages and their rendered evidence | "Does it work in a browser?" | QA Analyst | LB on a web build | SOC 15-1254.00 |
| 43 | Database Architect | Technical Head | Schema and data integrity | Schema, migration, and the migration run output | "Will the data survive this change?" | Technical Head | LB where data is touched | SOC 15-1243.00 |
| 44 | Systems Administrator / SRE | Engineering Manager | The thing staying up | Deployment runbook, monitoring, rollback plan | "What happens when it breaks at 3am?" | Engineering Manager, and Owner for any deploy | LB on a migration | SOC 15-1244.00 |
| 45 | **QA Analyst and Tester** (`qa-*`) | Delivery Manager, **never** the Technical Head | Trying to break the thing | Reproduction steps for each defect found | "What breaks, and exactly how do I make it break again?" | Delivery Manager | LB on any real surface | SOC 15-1253.00 (a separate SOC code from 15-1252.00) |
| 46 | Information Security Analyst | Delivery Manager | Whether the thing is safe to expose | Security findings with severity and reproduction | "What can an attacker do with this?" | Delivery Manager | LB on anything public or handling credentials | SOC 15-1212.00 |
| 47 | Penetration Tester | Information Security Analyst | Proving the exposure, not predicting it | Exploit evidence or a clean result | "Did the attack actually work?" | Information Security Analyst | Lux | SOC 15-1299.04 |
| 48 | IT Project Manager | Engineering Manager | Schedule and dependency of a technical programme | Schedule with critical path | "What slips if this slips?" | Delivery Manager | Lux (duplicates #3 at our scale) | SOC 15-1299.09 |
| 49 | DevOps Engineer / Platform Engineer | Engineering Manager | The path from merged code to a running release: pipeline, environments, cloud infrastructure. Keeping it up afterwards belongs to the Systems Administrator | Release pipeline and environment definitions, with the log of a rehearsed release and rollback | "Can this be released, and undone, the same way every time?" | Engineering Manager, and Owner for any deploy | LB on anything that is released | SOC 15-1252.00 (O\*NET lists "DevOps Engineer" as a reported title there; "Platform Engineer" is filed under 15-1299.08). ESCO 2512.7 cloud DevOps engineer |
| 50 | Prompt and Evals Engineer | Delivery Manager | The spawn prompts, and the evals that tell a good one from a bad one. Testing the product belongs to the QA Analyst and Tester | Recorded spawn prompt per agent, and an eval set per project with scores by prompt version | "Did the agent miss it, or did the prompt never ask for it?" | Delivery Manager | LB on any run that spawns agents | `SYN`. **No clean SOC code.** No prompt or evals title in O\*NET 31.1 or ESCO v1.2.0. Nearest SOC 15-1221.00 (O\*NET files "AI Engineer" there) / 15-1253.00 |

**Where row 49 stops.** The Systems Administrator / SRE (row 44) owns the thing staying up: the runbook, the monitoring, the rollback plan, and the answer at 3am. The DevOps Engineer owns the machinery that puts a release there and takes it back, and hands over once it is running. The official sources separate them too: SOC 15-1244.00 monitors and maintains systems, while O\*NET files the DevOps title under Software Developers. It builds and rehearses the path, and Rafiul approves every use of it: each deploy, push and paid call stays a hard gate (`PROTOCOL.md` section 6).

**Where row 50 stops.** The QA Analyst and Tester (row 45) tries to break what an agent built; this role tests the instructions the agent was given, before it builds anything. It never passes its own prompt: the senior above it rules on the prompt before the spawn (`PROTOCOL.md` section 12). The row is named for the work and not "prompt engineer", because neither classification carries that title: a search of the O\*NET 31.1 job titles for "prompt" returns only "Prompter", a theatre job, and ESCO returns the same.

---

## 12. Design

| # | Designation | Reports to | Accountable for | Deliverable | The one question it exists to answer | Verified by | Scale | Source |
|---|---|---|---|---|---|---|---|---|
| 51 | Art Director | Owner or Marketing Manager | The look holding together across pieces | Visual direction and a reference set | "Does this all look like one thing?" | Owner | Lux | SOC 27-1011.00 |
| 52 | Web and Digital Interface Designer (UI/UX) | Art Director or Product Manager | The screens people use | Designed screens with states and responsive behaviour | "Can someone get through this without help?" | Design Reviewer, then QA | LB on any UI build | SOC 15-1255.00 |
| 53 | Graphic Designer | Art Director | Static assets | Finished assets at spec | "Is this asset usable as delivered?" | Art Director | Lux | SOC 27-1024.00 |
| 54 | Motion / Video Editor | Art Director | Time-based assets | Cut, graded, exported video | "Does it hold attention to the end?" | Art Director | LB on a content project | SOC 27-4032.00 / 27-1014.00 |
| 55 | **Design Reviewer** | Art Director (never the designer) | Judging the design against the reference and the standard | Review verdict with named failures and screenshots | "Where does this fall short of the reference?" | Art Director | LB (verifier, section 21) | `SYN`, pattern taken from the editor/writer split |

---

## 13. Data and Analytics

| # | Designation | Reports to | Accountable for | Deliverable | The one question it exists to answer | Verified by | Scale | Source |
|---|---|---|---|---|---|---|---|---|
| 56 | Analytics Lead | Owner | The questions the data is asked and the honesty of the answers | Analysis plan and the headline findings | "What does the data actually support?" | Owner | Lux | `SYN`. Nearest SOC 11-9121.00 |
| 57 | Data Scientist | Analytics Lead | Modelling and inference | Model plus its validation output | "How confident should we be?" | Statistician | Lux | SOC 15-2051.00 |
| 58 | Business Intelligence Analyst | Analytics Lead | Reporting the business's own numbers | Dashboard or report with its query | "What is the number, and where did it come from?" | Analytics Lead | LB where figures leave the building | SOC 15-2051.01 |
| 59 | Data Engineer / Data Warehousing Specialist | Analytics Lead | The pipeline and the stored data | Pipeline with a run log | "Is the data arriving, complete?" | Database Architect | LB on a data project | SOC 15-1243.01 |
| 60 | Statistician | Analytics Lead (never the modeller) | Whether the method supports the claim | Methodological review | "Is this inference valid?" | Analytics Lead | LB where a figure goes to a client | SOC 15-2041.00 |
| 61 | Operations Research Analyst | Analytics Lead | Optimisation and scheduling questions | Optimisation model and recommended allocation | "What is the best allocation under these constraints?" | Analytics Lead | Lux | SOC 15-2031.00 |
| 62 | Statistical Assistant | Statistician | Preparing and checking data | Cleaned dataset with an exclusion breakdown | "Which rows are real?" | Statistician | LB wherever test rows exist | SOC 43-9111.00 |

---

## 14. Customer Success and Support

| # | Designation | Reports to | Accountable for | Deliverable | The one question it exists to answer | Verified by | Scale | Source |
|---|---|---|---|---|---|---|---|---|
| 63 | Support Manager | Owner | Response and resolution | Queue report, resolution times, escalation policy | "Is anyone waiting too long?" | Owner | N/T inside a run | SOC 43-1011.00 |
| 64 | Customer Success Manager | Support Manager | A named customer continuing to get value | Account health review and renewal recommendation | "Will this customer stay?" | Owner | **N/T** | **No SOC code.** An O\*NET search for the title returns 806 matches and no occupation of that name |
| 65 | Customer Service Representative | Support Manager | Answering the person in front of you | Resolved ticket with its resolution recorded | "Was this person's problem solved?" | Support Manager | N/T inside a run | SOC 43-4051.00 |
| 66 | Technical Support Specialist | Support Manager | Second-line technical diagnosis | Diagnosis and either a fix or a filed defect | "Is this a user problem or our bug?" | Engineering Manager | Lux | SOC 15-1232.00 |
| 67 | Onboarding / Training Specialist | Support Manager | Someone being able to use the thing | Onboarding material and a completion check | "Can they use it now?" | Technical Writer | Lux | SOC 13-1151.00 |

---

## 15. Operations

| # | Designation | Reports to | Accountable for | Deliverable | The one question it exists to answer | Verified by | Scale | Source |
|---|---|---|---|---|---|---|---|---|
| 68 | General and Operations Manager | Owner | Day-to-day running across functions | Operating plan and performance against it | "Is the machine running?" | Owner | Lux (overlaps #3 and #5) | SOC 11-1021.00 |
| 69 | **Quality Control Systems Manager** | Owner, not the producer | The quality system itself, not individual output | Quality standard, audit of conformance to it | "Is the process capable of producing good work?" | Internal Auditor | LB as a pattern (section 21) | SOC 11-3051.01 |
| 70 | Logistician | Operations Manager | Flow of material or work through the system | Flow plan and bottleneck analysis | "Where does the work pile up?" | Operations Manager | Lux | SOC 13-1081.00 |
| 71 | Purchasing Manager | Controller | What the company buys and on what terms | Approved supplier list and purchase decisions | "Should we buy this, from them?" | Controller | LB where paid services are chosen | SOC 11-3061.00 |
| 72 | Purchasing Agent | Purchasing Manager | Executing the purchase | Purchase order | "Has it been ordered correctly?" | Purchasing Manager | N/T (becomes a gate request) | SOC 13-1023.00 |
| 73 | Production, Planning and Expediting Clerk | Operations Manager | Keeping scheduled work moving | Schedule status and expedite actions | "What is late and who is on it?" | Operations Manager | Lux | SOC 43-5061.00 |
| 74 | Management Analyst | Owner | Whether the way we work could work better | Process findings and a change recommendation | "What is wasteful about how we do this?" | Owner | Lux | SOC 13-1111.00 |
| 75 | Session Continuity Coordinator | Delivery Manager | Work and its context surviving a session change. The project's documents belong to the Document Management Specialist | Checkpoint register: each working agent's latest checkpoint and its age, plus one resume tried from the record alone | "If this session ends now, can a fresh one carry on from the record alone?" | Delivery Manager | LB on any run that outlives one session | `SYN`. **No clean SOC code.** Nearest 13-1199.04 Business Continuity Planners, which is disaster recovery and not working context |

**Where row 75 stops.** The Document Management Specialist (row 94) keeps a project's documents findable and current for anyone, at any time. This role keeps one thing: the working state of a live run (doing, done, next, stuck) fit for a fresh session to pick up. It writes no agent's checkpoint for it; it finds the missing or stale one and sends it back. O\*NET's Business Continuity Planners recover a business after a disruption, which shares the word and the habit of rehearsing the recovery, and nothing else.

---

## 16. People / HR

Almost all of this function is `N/T` (section 20). It is in the catalogue because the owner asked for a whole company and because the designations are real, not because we should field them.

| # | Designation | Reports to | Accountable for | Deliverable | The one question it exists to answer | Verified by | Scale | Source |
|---|---|---|---|---|---|---|---|---|
| 76 | Human Resources Manager | Owner | The people system | Workforce plan, policy set | "Do we have the people we need?" | Owner | **N/T** | SOC 11-3121.00 |
| 77 | HR Specialist (recruiting) | HR Manager | Filling a named role | Shortlist with evidence against the spec | "Who should we hire for this?" | HR Manager | **N/T** | SOC 13-1071.00 |
| 78 | Training and Development Manager | HR Manager | Capability over time | Development plan and its completion record | "Are people getting better?" | HR Manager | **N/T** | SOC 11-3131.00 |
| 79 | Training and Development Specialist | T&D Manager | Delivering the training | Training material and assessment results | "Did they learn it?" | T&D Manager | **N/T** | SOC 13-1151.00 |
| 80 | Compensation, Benefits and Job Analysis Specialist | HR Manager | What a role is worth and what it is | Job description, pay band | "What is this role, and what does it pay?" | HR Manager | **N/T** for pay, **LB** for the job-analysis half (see section 20) | SOC 13-1141.00 |
| 81 | Human Resources Assistant | HR Manager | Records | Maintained personnel record | "Is the record correct?" | HR Manager | **N/T** | SOC 43-4161.00 |

---

## 17. Legal and Compliance

This is the function our system is thinnest in and the one with the highest payoff per role added.

| # | Designation | Reports to | Accountable for | Deliverable | The one question it exists to answer | Verified by | Scale | Source |
|---|---|---|---|---|---|---|---|---|
| 82 | General Counsel / Lawyer | Owner | Legal exposure | Legal opinion, approved or refused document | "Can we sign this?" | Owner | **N/T** as counsel; see section 20 | SOC 23-1011.00 |
| 83 | Compliance Manager | Owner (second line, per IIA) | Whether the organisation is following its own rules and external ones | Compliance assessment with exceptions listed | "Where are we out of compliance?" | Internal Auditor | LB in reduced form (gate checking) | SOC 11-9199.02 |
| 84 | Compliance Officer | Compliance Manager | Testing specific activities against specific rules | Test result per rule, exceptions raised | "Did this activity follow the rule?" | Compliance Manager | LB | SOC 13-1041.00 |
| 85 | Regulatory Affairs Specialist | Compliance Manager | External requirements applying to us | Requirements register and gap list | "What are we required to do that we are not doing?" | Compliance Manager | Lux | SOC 13-1041.07 |
| 86 | **Internal Auditor** | **Owner directly, never management** | Independent assurance on whether governance and controls worked | Audit report: scope, tests run, findings, evidence | "Did the controls actually hold, or were they bypassed?" | Owner | **LB, and the single highest-value import** | SOC 13-2011.00 + IIA Three Lines Principles 4 and 5 |
| 87 | Financial Risk Specialist | Controller | Financial exposure and its likelihood | Risk register with exposure quantified | "What could this cost us if it goes wrong?" | Internal Auditor | Lux | SOC 13-2054.00 |
| 88 | Security Management Specialist | Owner | Physical and information security posture | Security assessment and remediation list | "What is unprotected?" | Internal Auditor | Lux | SOC 13-1199.07 |
| 89 | Paralegal | General Counsel | Preparing and checking legal documents | Prepared document with citations checked | "Is this document complete and internally consistent?" | General Counsel | Lux, draft-only | SOC 23-2011.00 |

---

## 18. Administration / Front office

| # | Designation | Reports to | Accountable for | Deliverable | The one question it exists to answer | Verified by | Scale | Source |
|---|---|---|---|---|---|---|---|---|
| 90 | Administrative Services Manager | Owner | The administrative machinery working | Service standards and their performance | "Is the back office functioning?" | Owner | **N/T** | SOC 11-3012.00 |
| 91 | Executive Secretary / Executive Administrative Assistant | Owner | The executive's time and correspondence | Managed calendar, prepared briefing pack | "What does he need in front of him, when?" | Owner | **N/T** as a role; the briefing-pack deliverable moves to the Chief of Staff (section 25) | SOC 43-6011.00 |
| 92 | **Receptionist and Information Clerk** | Administrative Services Manager | First contact, and routing it | Routed enquiry, directory information | "Who should this go to?" | Administrative Services Manager | **N/T**, argued at length in section 20 | SOC 43-4171.00 |
| 93 | Office Clerk, General | Administrative Services Manager | Miscellaneous administrative work | Completed administrative task | "Is the filing done?" | Administrative Services Manager | **N/T** | SOC 43-9061.00 |
| 94 | Document Management Specialist | Administrative Services Manager | Documents being findable and current | Document index with versions and locations | "Where is the current version of this?" | Administrative Services Manager | **Lux, but the one admin role that nearly translates** (section 20) | SOC 15-1299.03 |
| 95 | Meeting, Convention and Event Planner | Administrative Services Manager | Events happening | Run sheet, supplier bookings | "Is the event ready?" | Administrative Services Manager | **N/T** | SOC 13-1121.00 |
| 96 | Data Entry Keyer | Administrative Services Manager | Getting data into the system accurately | Entered records with an error rate | "Is the data in, and correct?" | Statistical Assistant | **N/T** | SOC 43-9021.00 |
| 97 | Switchboard Operator | Receptionist | Connecting calls | Connected call | "Is the caller through to the right person?" | Receptionist | **N/T** | SOC 43-2011.00 |

**Count: 14 functions, 97 designations.** By `Scale`: **44 load-bearing**, **30 luxury at small scale**, **21 do not translate**, and 2 split (row 29, Business Development Manager, and row 33, Corporate Strategist: luxury in general, load-bearing only on the projects their rows name). Counted from the tables themselves, not estimated.

---

## 19. Span of control, and the 8-agent ceiling

### What the research actually says

**There is no optimal number, and that is the consensus finding, not a hedge.** Mackenzie (1978), Massie (1965) and Pugh et al. (1972) all argue no generally applicable optimum exists because the balance depends on too many variables. McKinsey's position is the same ("no single magic number that fits all types of managers and the work that they do"). Gallup's meta-analysis of more than 200,000 manager-led teams reaches the same conclusion. Treat any source that gives you one number as wrong.

**The classical numbers.** Graicunas (1933) suggested the maximum number of subordinates should be five, and probably four in most cases. Urwick's Principle of Interlocks: no superior can directly supervise more than five, or at most six, subordinates **whose work interlocks**. Urwick also put a figure on the asymmetry: each additional direct relationship represents roughly a 25% increase in power to delegate but more than a 100% increase in the burden of supervision and coordination. Davis (1951) gave 3 to 8 for higher-level managers and up to 30 for first-level supervisors, depending on the type of supervision.

**The modern numbers.** Historically averages near 1-to-4 were common; by the 1980s flattened structures moved averages closer to 1-to-10, enabled largely by inexpensive information technology. CEO span specifically: about 5 in 1986 to about 10 by the mid-2000s across roughly 300 Fortune 500 firms (Rajan and Wulf; Guadalupe, Li and Wulf).

**McKinsey's archetypes**, flagged weak because the page refused automated fetch twice and I have these only from search snippets: player/coach 3 to 5 direct reports, coach 6 to 7, supervisor 8 to 10 in one version and 11 to 15 in another, coordinator 15 or more. The two versions disagreeing on the supervisor band is exactly why this is flagged.

### How it changes with task similarity

This is the one place where the research is unambiguous and quantified, and it comes from Graicunas.

Graicunas counted three kinds of relationship a manager must attend to: direct single relationships (superior to each subordinate), cross relationships (subordinate to subordinate, in both directions, because "Dick's relationship with Harry differs from Harry's relationship with Dick"), and direct group relationships (superior to combinations of subordinates, because "Tom's relationship with Dick is different when Harry is present"). He then gave two sets of formulas: a **maximum case** where subordinates are responsible for interdependent work, and a **minimum case** where they are responsible for independent work.

Maximum case total: `f = n(2^n/2 + n − 1)`
Minimum case total: `f = 2^n + n/2(n − 1) − 1`

Computed (and checked against the figures Nickols quotes from Graicunas's own table: 44 at four subordinates, 100 at five, 222 at six, 24,564 at twelve):

| Direct reports `n` | Relationships, interdependent work | Relationships, independent work | Ratio |
|---|---|---|---|
| 1 | 1 | 1 | 1.0x |
| 2 | 6 | 4 | 1.5x |
| 3 | 18 | 10 | 1.8x |
| 4 | 44 | 21 | 2.1x |
| 5 | 100 | 41 | 2.4x |
| 6 | 222 | 78 | 2.8x |
| 7 | 490 | 148 | 3.3x |
| **8** | **1,080** | **283** | **3.8x** |

Read the two columns side by side. Six agents on independent pieces (78) is a lighter load than four agents on interdependent pieces (44 is lower, but five interdependent is 100, already above six independent). The crossover sits between four and five interdependent reports. That is the quantitative version of what `ORG-PATTERNS.md` already says in prose: "Do not use when: the two pieces share a file or a schema."

Graicunas himself made the same point qualitatively: "a group of six factory workers reporting to a supervisor presents a less complex problem than six division presidents reporting to the CEO of a large company. And six presidents of completely independent divisions present a simpler problem than six vice presidents of closely integrated divisions."

### How it changes with task uncertainty

Weaker evidence, and I want to be clear about that. No source I found measures the effect of uncertainty on optimal span directly. Gallup mentions uncertainty, but as pressure on leaders, not as a tested variable.

The nearest real result is Lawrence and Lorsch (1967), *Organization and Environment*, studying chemicals, food and packaging firms. Their finding: each subsystem's differentiation tracks the demands of its own subenvironment, firms whose differentiation and integration matched their environments performed better economically, and, other things being equal, differentiation and integration pull against each other so gaining one costs the other.

`SYN`: applied to span, that says an uncertain task forces more differentiation (the agent's approach diverges from what was planned), which raises the integration burden on the manager, which narrows the span that manager can hold. It does not say by how much. Treat "uncertain work narrows the span" as supported in direction and unquantified in magnitude.

A second supporting line, also `SYN` but grounded in our own document: `ORG-PATTERNS.md` already argues "Verification does not parallelise", and `PROTOCOL.md` section 9 requires a Function Head to rerun each staff agent's check itself, with evidence that is not a copy of the staff agent's. That makes verification serial by construction. Uncertain work produces more rejected reports, each of which costs the manager a full rerun. So the practical effect of uncertainty at our scale is a reduced span, via rework.

### Mapping onto 8 concurrent agents

The 8 is a **total concurrency budget**, not one manager's span. The two numbers interact:

| Rule | Value | Why |
|---|---|---|
| Max direct reports, interdependent work | **4** | Graicunas's own recommendation (five max, probably four), and the point at which cross and group relationships start doubling per added report |
| Max direct reports, independent work | **6** | Urwick's five-or-six for interlocking work is the ceiling even where interlocking is absent; the minimum-case column stays under 80 relationships at six |
| Max direct reports for a verifying manager | **3** | A Function Head reruns every check itself (`PROTOCOL.md` 9). McKinsey's player/coach band is 3 to 5; a Function Head is a player/coach with a mandatory rerun obligation, so take the bottom of that band. `SYN` |
| Max managing tiers under the chief of staff | **2** | 8 total with 4 as the widest span means two tiers reaches 1 + 2 + 4 at most before the budget is spent |
| Max direct reports for the Chief of Staff | **5** | CEO span averaged about 5 when an integrator layer existed. Our chief of staff is that integrator, so it takes the with-integrator number, not the 10 |

Concrete allocations within the budget of 8:

| Shape | Allocation | Fits |
|---|---|---|
| 1 + 3 | one Function Head, three interdependent staff | A single build with a shared schema |
| 1 + 1 + 4 | Delivery Manager, Function Head, four staff | One workstream, independent pieces |
| 1 + 2 + 4 | Delivery Manager, two Function Heads, two staff each | Two genuinely separate surfaces |
| 1 + 2 + 3 + 1 | Delivery Manager, two Function Heads, three staff, one QA reporting to the Delivery Manager | A build with a real surface |
| 1 + 5 (+1 writer) | Function Head, five independent researchers, one writer running after | Research fan-out. Only works because researchers never touch each other's work: minimum case, 41 relationships at five |
| 1 + 1 + 4 + 1 + 1 | Delivery Manager, Function Head, four staff, QA, Internal Auditor reporting to the Owner | Anything client-facing or money-touching |

Past 8, queue. `ORG-PATTERNS.md` already gives the four reasons and I will not restate them, except to add the quantitative one this section supplies: a ninth concurrent agent on interdependent work takes the relationship count from 1,080 to 2,376.

---

## 20. Which human designations do not translate

The brief asked for honesty here, so here it is, hardest case first.

### The receptionist

The owner named this one. The honest answer is that it should be **dropped as a role, because its function is already implemented.**

O\*NET 43-4171.00 describes receptionists as workers who "answer questions and provide information to the public, customers, visitors, and others about the organization's activities, and about where its departments, offices, and employees are located". Its top five tasks:

| O\*NET task | Translates? |
|---|---|
| Operate a telephone switchboard to answer, screen or forward calls | No. No phone. |
| Greet people entering the establishment, find out why they came, and direct or escort them | No. No premises, no visitors. |
| Receive payments and record receipts for services | No, and it would be a hard gate if it did. |
| Schedule appointments and maintain appointment calendars | No. Nothing has a calendar. |
| Send information or documents to customers by computer, mail or fax | No. Any outbound message is a hard gate. |

Four of the five are void and the fifth is forbidden. What survives is the **routing** half of the description: taking an inbound thing, working out what it is about, and getting it to the right person. That is real and it is load-bearing.

But we already do it. `PROTOCOL.md` section 7 gives every agent an inbox and requires a reply to every item. `ORG-PATTERNS.md` says the commander "routes inbox items". The commander is already the receptionist, in the only sense that survives the translation. Adding a `receptionist` agent would insert a hop between Rafiul and the chief of staff that adds a handoff and no artifact.

`SYN` verdict: **drop the role, keep the function, and name it explicitly in the chief of staff's accountabilities** so it stops looking like a gap. If intake volume ever genuinely exceeds what the chief of staff can route, the right role to add is not a receptionist but a **Document Management Specialist** (SOC 15-1299.03, row 94), whose deliverable is a document index with versions and locations. That is the one administrative role with an artifact that survives contact with a laptop.

### People / HR, as a whole

Agents are spawned and they die inside one run. There is no tenure, no pay, no morale, no career, and no development across time. Recruiting, compensation, benefits, training, payroll and personnel records all have nothing to attach to.

One piece survives: the **job-analysis** half of SOC 13-1141.00, which is the work of saying what a role is. That is exactly what `/myarmy` planning already does when it designs the chain of command and writes `BRIEF.md`. It is a planning activity, not a standing role. Do not field an `hr` agent.

### Sales and deal closing

An agent cannot sign, cannot commit the company, and cannot send a message to a client (hard gate). A Deal Closer therefore becomes a **drafter**: it produces the proposal, the negotiated-terms memo and the objection-handling note, and Rafiul sends and signs. Keep the role, rename the deliverable. The same applies to Lead Acquisition, which translates well as research and enrichment, as long as its deliverable is a list with per-lead evidence and never an outbound message.

### Legal

An agent is not counsel and must not be presented as giving legal advice. The role becomes a **reviewer**: it reads a document and produces a flag list (unbounded liability, auto-renewal, assignment, IP assignment, jurisdiction) for a human to act on. The verdict is "here is what a lawyer would want to look at", never "this is safe to sign". Keep it as a reviewer with a flag-list deliverable, and never as an approver.

### Public relations and anything speaking in the company's name

Hard gate territory already. Draft-only, same as sales.

### Customer Success

There are no customers inside a run. Drop. Note the supporting evidence that this is a young and loosely defined designation: an O\*NET search for "customer success manager" returns 806 matches and no occupation of that name.

### Operations, mostly

General and Operations Manager, Administrative Services Manager and Facilities overlap the Delivery Manager and Chief of Staff and add a layer with no distinct artifact. Purchasing Agent collapses into a gate request. Order Clerk, Data Entry Keyer, Switchboard Operator and Office Clerk have no work here at all.

### What transfers best, and is currently missing

**Internal Audit (row 86).** It is the single highest-value import in this catalogue, it is cheap, and it already has a framework defining exactly the independence property our QA rule gropes toward. Section 21 and section 25 both lean on it.

---

## 21. Who verifies whom

Real companies run far more verifier roles than one QA line. The pairs below are all real designations or real governance roles, with the framework that establishes the independence requirement.

| Verifier | Verifies | Reports to (not the verified) | Framework source |
|---|---|---|---|
| Internal Auditor | Management, including first and second line roles, risk and compliance | The governing body | IIA Principles 4 and 5. Principle 5: "Internal audit's independence from the responsibilities of management is critical to its objectivity, authority, and credibility. It is established through accountability to the governing body; unfettered access to people, resources, and data needed to complete its work; and freedom from bias or interference in the planning and delivery of audit services." |
| External Auditor | The accounts, and the finance function | Members at a general meeting, on an Audit and Risk Committee recommendation | CGI Schedule of Matters Reserved 5(m) |
| Audit and Risk Committee | Internal controls, reserves policy, supplier bank detail validation, expenses policies | The board | CGI Schedule 8(d) to 8(h) |
| Controller / Finance Director | Budget holders' spend above a threshold | The board, and co-approves with the Chief Executive | CGI Scheme of Delegation 5(a), 5(b) |
| Budget Analyst | Budget estimates, "for completeness, accuracy, and conformance with procedures and regulations" | The Controller, not the estimator | O\*NET 13-2031.00. The occupation description is literally a verifier definition |
| Remuneration Committee | The Chief Executive, on salaries above £100,000 | The board | CGI Scheme of Delegation 6(c) |
| Board / governing body | The Chief Executive, via "oversight of the discharge by the Chief Executive of the day to day business" | Itself | CGI Schedule 1(g) |
| Compliance Officer (second line) | Operating units, against specific rules | The Compliance Manager, not the unit | IIA Principle 3: second line roles "assist with managing risk", distinct from first line delivery |
| QA Analyst and Tester | Software Developers | A manager other than the developer's | SOC gives 15-1253.00 as an occupation separate from 15-1252.00. Our rule in `ORG-PATTERNS.md` pattern 4 already encodes the reporting line |
| Quality Control Systems Manager | The production process, not individual output | Senior management, not production | SOC 11-3051.01, distinct from 11-3051.00 Industrial Production Managers |
| Editor | Writers | The function head, not the writer | SOC 27-3041.00 Editors, distinct from 27-3043.00 Writers and Authors |
| Proofreader / Copy Marker | Finished copy | The editor | SOC 43-9081.00 |
| General Counsel / Legal review | Anything contractual, and any litigation | The Owner | CGI Scheme of Delegation 7 (contracts have their own approval limits, separate from expenditure) and 4 (no litigation without the Chief Executive's written consent) |
| Information Security Analyst / Penetration Tester | Engineering's output | A manager other than the builder's | SOC 15-1212.00 and 15-1299.04, both distinct from 15-1252.00 |
| Statistician | Data Scientists and anyone producing a figure | The Analytics Lead, not the modeller | SOC 15-2041.00, distinct from 15-2051.00 |
| Statistical Assistant | Which rows in a dataset are real | The Statistician | SOC 43-9111.00 |
| Design Reviewer | Designers | The Art Director, not the designer | `SYN`, by analogy with the editor/writer split |

**The rule holds, and the framework states it outright.** Our standing rule that a verifier never reports to the person whose work it checks is IIA Principle 5, almost verbatim.

**Where real companies break it, and what they do about it.** The IIA's Statement of Position notes that when the chief audit executive assumes second-line responsibilities, "appropriate safeguards must be in place to protect the internal audit function's independence and support internal auditors' objectivity". The IIA also notes that a defining characteristic of third line roles is independence from management, safeguarded "by not making decisions or taking actions that are part of management's responsibilities (including risk management) and by declining to provide assurance on" its own work.

`SYN`, applied to us: a Function Head that both builds and verifies is a blended first-and-second-line role. `PROTOCOL.md` already supplies the safeguard (rerun the check yourself, with evidence that is not a copy). What it lacks is the third line. An Internal Auditor reporting to Rafiul directly, checking whether the verdicts were real rather than transcribed, is the missing piece, and the IIA's own test is the right one: compare the `--evidence` string on the verdict against the `--evidence` string on the staff report. Identical strings mean nothing was verified. That is a one-command audit.

---

## 22. Project archetype to roster

Headcounts exclude the Owner (human) and the Chief of Staff (the terminal session, which `ORG-PATTERNS.md` says does not count). All rosters stay at or under 8.

### A. Build a web app

**Minimum (3).** `th-build` (Architect, #40) with `staff-a` and `staff-b` (Software Developer, #41). The Architect owns the interface and reruns both checks.

**Fuller (7).**
```
Owner (human)
└── Chief of Staff
    └── Delivery Manager (#3)
        ├── th-build (Architect #40)
        │   ├── staff-a (Software Developer #41)
        │   └── staff-b (Web Developer #42)
        ├── th-design (UI/UX Designer #52)
        │   └── staff-c (Graphic Designer #53)
        └── qa-1 (QA Analyst #45, reports to Delivery Manager)
```
Add Information Security Analyst (#46) as an eighth if the app is public or handles credentials.

### B. Audit an existing codebase

**Minimum (4).** Function Head (#4) over three parallel researchers (Software Developer #41 reading in read-only mode), collapsing to the Function Head as writer. This is `ORG-PATTERNS.md` pattern 5.

**Fuller (7).**
```
Chief of Staff
└── th-research (Function Head #4)
    ├── researcher-a (Software Developer #41) ──┐
    ├── researcher-b (Database Architect #43) ──┤
    ├── researcher-c (Information Security Analyst #46) ──┤
    ├── researcher-d (QA Analyst #45, test coverage) ──┤
    └── writer (Technical Writer #37) ◄─────────┘
+ Internal Auditor (#86) reporting to the Owner, checking that findings were reproduced and not deduced
```
Researchers return findings only. One writer. Five independent researchers under one head is the minimum case, 41 relationships, which is why this shape goes wider than any other.

### C. Run a lead-generation campaign

**Minimum (3).** Sales Manager (#13) over two Lead Acquisition agents (#16). Deliverable is a qualified list with per-lead evidence, no outbound anything.

**Fuller (6).**
```
Chief of Staff
└── Sales Manager (#13)
    ├── Lead Acquisition (#16) x2
    ├── Market Research Analyst (#22)  [who is worth targeting]
    ├── Sales Operations Analyst (#17) [is the list data true]
    └── Proposal / Bid Writer (#18)    [the outreach draft, unsent]
```
Every outbound message is a hard gate. The roster produces drafts and lists.

### D. Launch a product

**Minimum (4).** Marketing Manager (#20) over Content Writer (#24) and Technical Writer (#37), with Editor (#25) reporting to the Marketing Manager, not to the writer.

**Fuller (8).**
```
Chief of Staff
└── Delivery Manager (#3)
    ├── Marketing Manager (#20)
    │   ├── Content Writer (#24)
    │   └── Search Marketing Strategist (#23)
    ├── th-build (Architect #40)
    │   └── Software Developer (#41)
    ├── Editor (#25)          [reports to Delivery Manager]
    └── qa-1 (QA Analyst #45) [reports to Delivery Manager]
```
Editor and QA both sit outside the line they check. That is the whole point of the shape.

### E. Produce a content batch

**Minimum (3).** Marketing Manager (#20), Content Writer (#24), Editor (#25). The Editor never reports to the Writer.

**Fuller (6).**
```
Chief of Staff
└── Marketing Manager (#20)
    ├── Content Writer (#24) x2
    ├── Motion / Video Editor (#54)
    ├── Editor (#25)              [verifier, outside the writing line]
    └── Proofreader (#26)         [reports to Editor]
```

### F. Close a client deal

**Minimum (3).** Sales Manager (#13), Account Executive / Deal Closer (#14) drafting, General Counsel (#82) as flag-list reviewer reporting to the Owner.

**Fuller (6).**
```
Owner (human, signs)
└── Chief of Staff
    ├── Sales Manager (#13)
    │   ├── Account Executive / Deal Closer (#14)
    │   ├── Sales Engineer (#15)        [can we actually deliver it]
    │   └── Proposal / Bid Writer (#18)
    ├── General Counsel (#82)           [flag list, reports to Owner]
    └── Cost Estimator (#9)             [what does delivering this cost us]
```
Nothing here contacts the client. Every artifact is a draft for Rafiul.

### G. Migrate infrastructure

**Minimum (4).** Engineering Manager (#39), Systems Administrator / SRE (#44), Database Architect (#43), QA Analyst (#45) reporting to the Engineering Manager's manager.

**Fuller (7).**
```
Chief of Staff
└── Delivery Manager (#3)
    ├── Engineering Manager (#39)
    │   ├── Systems Administrator / SRE (#44)
    │   ├── Database Architect (#43)
    │   └── Software Developer (#41)
    ├── qa-1 (QA Analyst #45)
    └── Internal Auditor (#86)   [reports to Owner: was the rollback actually tested]
```
Every deploy, every destructive step and every reset is a hard gate. The SRE's deliverable includes the rollback plan and the evidence it was exercised, not asserted.

### H. Answer a research question

**Minimum (2).** Function Head as researcher-writer, plus one researcher. Below that, the Chief of Staff does it directly (pattern 1).

**Fuller (6).** Research fan-out, identical in shape to archetype B: three to four independent researchers plus one writer under one Function Head. Researchers return findings with sources and write no prose for the deliverable.

| Archetype | Minimum | Fuller |
|---|---|---|
| A. Build a web app | 3 | 7 (8 with security) |
| B. Audit a codebase | 4 | 7 |
| C. Lead-generation campaign | 3 | 6 |
| D. Launch a product | 4 | 8 |
| E. Content batch | 3 | 6 |
| F. Close a client deal | 3 | 6 |
| G. Migrate infrastructure | 4 | 7 |
| H. Research question | 2 | 6 |

---

## 23. The cost role

### Who owns project cost in a real company

Four roles, and they are not interchangeable:

| Role | Owns | Source |
|---|---|---|
| Project Manager | The cost baseline day to day, within a delegated tolerance | PRINCE2: the project manager holds work-package tolerance and informs the board only when a forecast breaches it |
| Project Accountant / Cost Controller | Producing the numbers: actuals, variance, forecast | SOC 13-2011.00 |
| Budget Analyst | Checking the estimates and watching the trend. O\*NET tasks include "Review monthly department budget and accounting reports to keep spending under control" and "Review operating budgets to identify trends that affect funding needs" | SOC 13-2031.00 |
| Controller / Finance Director | Co-approval above a threshold, and the integrity of the whole | CGI Scheme of Delegation 5(a): above £25,000 budgeted requires the Chief Executive **or** the Finance Director; unbudgeted at £75,000 requires the Chief Executive **and** the Finance Director |

Above all of them, the board approves "annual operating and capital expenditure budgets and any material changes to them" (CGI Schedule 1(c)). The owner's instinct to have "an accountant tracking that specific project's cost" is correct and the real-company answer is that it is the **Project Accountant / Cost Controller** (row 7), checked by a **Budget Analyst** (row 8), with the **Controller** (row 6) holding approval.

### What they actually produce

| Artifact | Definition | Source |
|---|---|---|
| Cost baseline (BAC) | Approved budget at completion | PMI |
| Actual cost (AC) | Spent to date | PMI |
| Earned value (EV) | Value of work actually completed | PMI |
| Cost variance (CV) | `EV − AC` | PMI: "cost variance as earned value minus actual cost" |
| Cost performance index (CPI) | `EV / AC` | PMI: "CPI as earned value divided by actual cost" |
| Schedule performance index (SPI) | `EV / PV` | PMI: "calculated by dividing the Earned Value by the Planned Value" |
| Burn rate | Spend per unit time | `SYN`, standard practice |
| Estimate at completion (EAC) | Forecast total cost | PMI |
| Variance analysis report | Cause and corrective action, produced when a threshold is crossed | Widely used; see cadence below |

### At what cadence

Two rhythms, and conflating them is the common mistake.

**Time-driven.** PRINCE2's highlight report goes out on a fixed rhythm, the wiki's example being "every Friday", whether or not anything notable happened. Checkpoint reports from team managers to project managers run on their own regular cadence. The board approves the budget annually (CGI Scheme of Delegation 2(b): the Chief Executive "must present annually for approval by the CGIUKI Board, a business plan, which sets out the budget").

**Event-driven.** An exception report is triggered when a tolerance is exceeded or is forecast to be exceeded, not by the calendar. PRINCE2's example cost tolerance is a forecast overspend of up to 5% being within tolerance. In earned value practice the convention is a 10% band: the US Department of Commerce required project performance reports to discuss variances beyond 10%, defined as CPI, SPI or CSI below 0.90 or above 1.10. The PMI article says the 10% band rests on research showing cumulative CPI tends to stay near its value at about 20% completion, argues that "once a cost variance crosses the 10% threshold, it is too late to recover costs without some type of management or contractual action", and moves its own alarm to 5%.

`SYN` for us: **weekly cost line in the Friday report, exception report at 110% of baseline forecast, and a 5% early warning on the dashboard only.** The PMI argument that 10% is already too late applies more strongly to us than to a construction project, because a run finishes in hours.

### What the role needs as INPUT

This is the part that decides whether the role works at all. It is `SYN`, because no framework describes token telemetry, but each item exists because one of the artifacts above cannot be computed without it.

**Per API call, emitted by the harness and not self-reported by the agent:**

| Field | Needed for |
|---|---|
| `runId`, `agentId`, `taskId` | Attributing cost to a task, which is what makes variance analysis possible |
| Timestamp | Burn rate |
| Model id | Pricing, since models differ by an order of magnitude |
| Input tokens | AC |
| Cached input tokens, counted separately | AC. Cached reads are priced differently and conflating them overstates cost |
| Output tokens | AC |
| Tool-call count | Explaining variance, since a loop is the usual cause |

**Per non-token paid call:** provider, endpoint, units consumed, unit price, and the gate approval id that authorised it. Without the approval id, a paid call cannot be reconciled against a gate, and the finance role cannot tell an authorised cost from an unauthorised one.

**A price table:** model id to price per million tokens, per token class, versioned by date. Without versioning, a rerun of last month's numbers silently changes.

**The baseline, and this is the one that is missing.** `/myarmy` already prices headcount against wall-clock time during planning. The cost role needs that estimate stored per task: estimated tokens or estimated cost per task, as approved. Without a baseline there is no PV, so no EV, so no CV, no CPI and no EAC. A cost role with actuals and no baseline can produce exactly one number, the running total, which is a meter reading and not accountancy. If only one thing in this section gets built, build the stored baseline.

**A task to cost map**, so that "this run cost $14" becomes "the schema migration cost $9 of a $3 estimate", which is the only form in which the number changes a decision.

---

## 24. Reserved powers: what ours is missing

Our hard gates (`PROTOCOL.md` section 6) are: deploying anything anywhere; pushing to a remote, force-pushing, or opening a PR; any paid API call; any SMS, email or message to a client or third party; anything destructive; anything that spends money.

The comparison below is against the Chartered Governance Institute UK & Ireland's own Schedule of Matters Reserved and Scheme of Delegation, which is a real schedule in force at a real body, with real numbers in it.

### What a real schedule reserves that ours does not

| Gap | What the real schedule does | Why it matters here | Severity |
|---|---|---|---|
| **No tiering, only a binary** | Budgeted spend: £5,000 an Approved Budget Holder, £25,000 one Executive Director, above £25,000 the Chief Executive or Finance Director. Unbudgeted: £10,000 Chief Executive or Finance Director, £75,000 both, above £75,000 the board | Ours treats a $0.004 call and a $40 call identically. The result is approval fatigue on the cheap end and no extra scrutiny on the expensive end. A large spend can also be split into many individually-approved small ones | High |
| **The plan that commits the spend is not gated** | The board approves "annual operating and capital expenditure budgets and any material changes to them" (1(c)) | We gate the spend and never gate the plan. A roster approved at planning time implicitly commits token cost that is never approved as a number | High |
| **Changing the delegation rules is not reserved** | "Approval of the Scheme of Delegation" and "Approval of this Schedule of Matters Reserved" (6(b), 6(c)) | An agent editing `PROTOCOL.md`, the recognised tag list, or the autopilot setting is the highest-value attack on this entire system, and nothing stops it. The rules about gates must themselves be behind a gate | **Critical** |
| **No catch-all for material impact** | "Any decision likely to have a material impact on the CGIUKI Group from any perspective, including, but not limited to, strategic, reputational, financial or operational" (10(f)) | Our six triggers are all mechanical. Publishing an artifact, making a repo public, choosing a licence, writing a commit message under someone's name, naming a real person in output: none of these hit a trigger, and all are reputational | **Critical** |
| **Contractual commitment is not separated from spend** | Clause 7 covers anything requiring "execution of a contract or other document", with its own limits, and 5(a) says expressly that the expenditure limits "apply to expenditure that does not require the execution of a contract" | We have no concept of commitment without payment. Accepting a free-tier ToS, creating an account, accepting a licence, generating an API key under terms: all contractual, all currently ungated because they spend nothing | High |
| **Ceasing part of the work is not reserved** | "Any decision to cease to operate all or any material part of the business" (1(f)) | An agent quietly dropping a requirement looks reversible and is not. It changes the deliverable without anyone approving the change | Medium |
| **Appointment and removal are not reserved** | Appointment or removal of the Chief Executive, of committee chairs, and of the external auditor (5(h), 5(k), 5(m)); and recruiting any new employee needs the Chief Executive's prior written approval (6(a)) | Spawning agents is ungated, and so is re-pointing a reporting line. Moving a QA agent to report to the Function Head it checks destroys the independence property and triggers nothing | **Critical** |
| **Conflicts of interest are not authorised anywhere** | "Authorising conflicts of interest where permitted by the byelaws" (7(b)) | We have the verifier-independence rule but no mechanism that detects or authorises an exception to it | High |
| **No scheduled assurance** | The board receives reports annually on, and reviews the effectiveness of, the risk and control processes (4(b)) | We have per-task verdicts and no periodic check that the verdicts were real. This is the Internal Auditor role (#86) and the one-command test in section 21 | High |
| **No credential handling policy** | A reserved "Policy for validation of supplier bank details" (8(f)) | Writing, rotating or printing a secret is neither destructive nor a spend, so it passes all six gates | High |
| Litigation threshold (10(e), £30,000) | Reserved | Not applicable to us. Saying so rather than inventing an analogue | n/a |

`SYN`: the three marked Critical share one property. They are all second-order, meaning they change the rules rather than the work. Our gate list is a good first-order list and has no second-order clause at all. The minimum fix is one more recognised tag, `governance`, that fires on any edit to `PROTOCOL.md`, the gate list, the autopilot setting, the agent roster, or a reporting line, plus the material-impact catch-all written in the same open-ended language the CGI schedule uses.

---

## 25. What Rafiul gets, and when

### The framework position

**Separate the two rhythms.** PRINCE2 distinguishes time-driven reports (highlight reports on a fixed cadence, "every Friday, whether or not anything notable happened") from event-driven ones (exception reports, triggered when a tolerance is exceeded or forecast to be exceeded). PRINCE2 is explicitly not prescriptive about frequency.

**Cascade the tolerances.** Corporate or programme sets project tolerance, the project board sets stage tolerance, the project manager sets work-package tolerance, and the team manager reports issues. Each level operates within its own tolerance and escalates only when a forecast breaches it. Small variances within tolerance are handled by the level that holds the tolerance.

**Tolerance is two-sided.** The PRINCE2 example is worth copying exactly: a forecast finish up to one month late is within tolerance, but a forecast finish more than two months **early** must go to the board so it can decide how to use the opportunity. Good news above a threshold is also an exception.

**Do not send the apex operating detail.** Mintzberg's strategic apex manages the organisation's relationship with its environment; it is the middle line that turns objectives into operational plans. Sending apex-level reporting to the middle line's level of detail collapses the distinction the structure exists to create.

**The board's own cadence**, from the CGI schedule: an annual business plan and budget presented for approval (Scheme of Delegation 2(b)), performance reviewed against aims, objectives, plans and budgets with corrective action ensured (1(c), 1(d)), risk and control effectiveness reports received annually (4(b)), and committee reports received on an ongoing basis (6(e)).

### The concrete design, labelled `SYN`

For a human chief executive over several concurrently running projects:

| Cadence | What reaches him | Format | Threshold |
|---|---|---|---|
| **Continuous, interrupt** | Hard gates (all of section 6, plus the additions in section 24) | One question, safest option first, with the evidence that prompted it | Any. These never batch and never time out into a yes |
| **Daily** | One line per running project | Project, state, percentage of cost baseline consumed, next gate, oldest unanswered ask with its age | Never more than one line per project. If a project needs more than one line, it is an exception, not a daily item |
| **Weekly** | Per project: tasks completed against planned, cost actual against baseline with CPI, the verdict ledger (accepted and rejected counts), open asks by age | The highlight report. Fixed day, sent whether or not anything notable happened | Fixed cadence, no threshold |
| **End of run** | Assurance report | Internal Auditor (#86): scope, tests run, findings with evidence, and specifically whether any verdict's evidence string matched the staff report's | Every run that touched client data, money, or anything public |
| **By exception, immediately** | See the threshold table below | Exception report: what breached, by how much, the forecast, the cause, and the options | Stated numerically below |

### The exception threshold

A threshold with no number is not a threshold. These are `SYN`, each anchored to a cited convention:

| Trigger | Threshold | Anchored to |
|---|---|---|
| Cost | Forecast run cost above **110%** of approved baseline. Dashboard warning at 105% | The EVM 10% band (CPI below 0.90 or above 1.10); PMI's argument for 5% gives the warning level |
| Cost, single agent | Any single agent exceeding **2x** its estimated token budget | `SYN`. A runaway loop is our characteristic failure and it shows up here long before the run total moves |
| Time | Forecast finish beyond stage tolerance, **and** a forecast finish far enough ahead of plan to change what else could be done | PRINCE2's two-sided example: more than two months early also escalates |
| Quality | The **same** agent's report rejected a **second** time on the same task | `SYN`. One rejection is the system working, as `PROTOCOL.md` section 9 intends. Two is a signal the agent cannot do the work, which is a decision he owns |
| Independence | Any verifier reporting, directly or transitively, to the agent it verifies | IIA Principle 5. This should be impossible, so if it fires, something changed the roster |
| Governance | Any edit to the gate list, `PROTOCOL.md`, autopilot state, the roster, or a reporting line | Section 24, CGI 6(b) and 6(c) |
| Blocked | An agent blocked for the protocol's roughly twenty `ask:wait` passes | `PROTOCOL.md` section 4 already sets this; it should surface to him, not only be logged |

### What stays inside the chain

Individual task status and ETAs, every `log` line, rejected reports that were fixed on the first attempt, intra-tier dependency notes, each Function Head's rerun output, and the `gate` polling. None of this reaches him. It belongs to the Delivery Manager and the Function Heads, who hold the tolerance for it, and it is visible on the dashboard if he goes looking without being pushed at him.

---

## 26. Rooms and departments

The owner asked for rooms as well as departments: a meeting room, a dev room, a marketing room, an editor, and a manager. Half a page, because this informs a later module.

**Real organisations do distinguish the two, and the distinction is durable.** Mintzberg's five parts are an answer to "who belongs where", which is the department question. His five **coordinating mechanisms** are the answer to "how does work get joined up", which is the room question. They are separate axes in the same framework, which is the best evidence that the owner's instinct is structurally sound rather than a metaphor.

The general shape in real organisations:

| Thing | What it is | Has decision rights? | Has a named output? | Example |
|---|---|---|---|---|
| **Department / org unit** | A standing home. You belong to it, you are evaluated in it, it holds a budget | Yes, within its delegated authority | Yes, a continuous one | Finance; Engineering |
| **Standing team** | A durable group inside or across units with its own backlog | Within work-package tolerance | Yes | A squad owning one service |
| **Committee** | A constituted forum with terms of reference, members, a quorum and minutes | **Yes, formally delegated** | Yes: minutes and resolutions | Audit and Risk Committee; Remuneration Committee |
| **Working group / task force** | Temporary, convened for one question, dissolves on delivery | No, recommends only | Yes: a recommendation | A market-entry group |
| **War room** | Temporary and co-located, for an incident | No, it borrows the incident commander's | Yes: incident timeline and resolution | A production outage room |
| **Editorial desk** | A standing verification forum, deliberately outside the producing line | Yes: publish or hold | Yes: an editorial verdict | A newsroom desk |
| **Stand-up / ceremony** | A recurring synchronisation event | No | Weak: a surfaced blocker list | Daily stand-up |
| **Room (physical)** | A space. Nothing more | No | No | A meeting room |

The CGI schedule shows the formal end of this clearly: the board "has chosen to exercise its management responsibility through a series of standing committees", each with board-approved terms of reference, each "required to report back to the CGIUKI Board on its activity and make recommendations". A committee is a room with decision rights and a minute. That is the model worth copying.

**Mapping the owner's five**, with the catalogue's own test applied (a thing with no deliverable is not a thing):

| Named | Maps to | Verdict |
|---|---|---|
| **Editor** | **An editorial desk**, and also a designation (#25, SOC 27-3041.00) | **Real on both axes.** It is a department member and a forum with publish-or-hold rights and a named output, the editorial verdict. Keep it as both |
| **Manager** | A designation, not a room: Delivery Manager (#3) or Function Head (#4) | **Real as a designation.** Not a room. Do not model it as one |
| **Dev room** | A **standing team**, SOC-grounded as Engineering (section 11) | **Real, but it is a department, not a room.** Calling it a room adds nothing the `th-build` subtree does not already carry |
| **Marketing room** | Same: a department (section 8) | **Real as a department, not a room.** Same reasoning |
| **Meeting room** | A physical space | **Not real here.** No decision rights, no output, and "attends meetings" is explicitly disqualified by the brief's own rule. If a forum is wanted, the thing to model is a **committee or working group with terms of reference and a minute**, convened for one question and dissolved on delivery, not a persistent room agents sit in |

`SYN` recommendation for the later module: model **two** room types and no more. A **working group**, temporary, convened for one named question, producing a recommendation, dissolving on delivery, with no decision rights; and a **desk**, standing, holding accept-or-hold rights over a named class of artifact, staffed by a verifier who does not report to the producer. Everything else the owner named is already a department or a designation, and a persistent "meeting room" has no output and should not be built.
