# Chamfer AI — Pitch Deck

**One platform for the whole design loop — ideate, specify, generate, verify, optimize.**
CAD generation is the core. The engineering guidance around it is the product.

---

## Slide 1 — Title

**Chamfer AI**

*Describe a part in English. Our agent writes the CAD code, runs it, inspects the geometry, and repairs itself until the part is right.*

**One platform for the whole design loop — ideate, specify, generate, verify, optimize.**

**CAD generation is the core. The engineering guidance around it is the product.** We don't just hand you a model — we tell you the design alternatives you didn't consider, the manufacturing approach that costs less at your volume, and where you're over-spending on material and tolerance.

> AI transformed software, art and finance. Mechanical engineering — where every physical product begins as a CAD model — has not yet had that transformation. That's the gap we're building into.

**Visual:** product screenshot of the 3D viewport with the agent timeline visible. No stock imagery.

---

## Slide 2 — Problem

**Title as claim:** *General-purpose LLMs are bad at CAD — and they fail in three specific, expensive ways.*

### 1. They guess dimensions

*"Make me a mounting bracket for a motor"* is how a real engineer talks. That prompt is under-specified. A general LLM doesn't ask — it invents a hole diameter and moves on.

The ProCAD paper measured this directly: on a 2,469-sample ambiguous-prompt test set, Claude Sonnet 4.5 as a single model produced an **invalidity ratio of 14.6%**.

### 2. The code is often invalid or unbuildable

CAD scripting needs exact selectors, valid solids, legal operation order. General models hallucinate all of it.

- The **MUSE benchmark** found LLMs "fail to reliably satisfy functional, manufacturing, and assembly requirements"
- **Text2CAD-Bench**: text-to-CAD "remains largely unsolved beyond basic geometry" — chamfers, fillets, sweeps and lofts largely absent
- A **Cambridge study** had GPT-4o produce correct geometry on only **10 of 15** bracket tasks

### 3. It's expensive

Zero-to-CAD's own baseline shows the gap: off-the-shelf Qwen3-VL-2B scored **6.6% success** before fine-tuning. Brute-forcing that with a frontier model is what kills interactive design.

### And the cost of getting it wrong lands in manufacturing, not in software

$$\text{fix cost} \;=\; 1\times \;\to\; 3\text{–}8\times \;\to\; \underbrace{7\text{–}16\times}_{\textbf{manufacturing}} \;\to\; 21\text{–}78\times \;\to\; 29\text{–}1500\times$$

*(Requirements → design → manufacturing → integration/test → operations. NASA / Stecklein et al., peer-reviewed. The 7–16× manufacturing rung is the one that matters here.)*

- **86% of total cost is determined before design freeze**, and **34% before concept freeze**. Design defects arising before concept freeze require **13× more corrective work**. *(Tan, Otto & Wood, Design Science 2017 — peer-reviewed; single aerospace OEM, so present as "a large aerospace study")*
- **Engineering change orders consume one-third to one-half of engineering capacity**, and 20–50% of tool costs. *(INSEAD faculty research)*

**Say out loud:** a mesh or a guess is not acceptable here. Engineering needs parametric, editable, manufacturable geometry. Bad geometry doesn't fail on a screen — it fails on a test rig four months later.

---

## Slide 3 — The gap is bigger than generation: the whole loop is broken

**Title as claim:** *Design decisions are made blind — and the tools that should inform them don't talk to each other.*

An engineer designing a bracket today makes five decisions in sequence, and **each one is a separate tool with no shared context:**

| # | Decision | Tool today |
|---|---|---|
| 1 | **What should I build?** — competitive landscape, existing patents, what's on the market | Nothing. Web search at best |
| 2 | **What are my constraints?** — budget, materials, manufacturing capability, tolerances, lead times | A spreadsheet and tribal knowledge |
| 3 | **Design it** | CAD |
| 4 | **Verify it** — simulation, tolerance stack-up, manufacturability | A separate simulation suite |
| 5 | **Make it cheaper** — cost estimation, DFM feedback, material optimization | Another tool, run later, by someone else |

### The consequence is measurable in money

- **Over-specified tolerances** are the classic hidden cost. Precision parts run **30–50% more expensive** than standard-tolerance components *(industry practitioner estimates — see appendix)*. One documented case cut machining cost **22% simply by relaxing tolerances that were never functionally required**
- **~70% of manufacturing cost is determined in the design phase** — these decisions are made long before anyone sees a quote *(widely used industry figure; note the "80% / DARPA" variant is academically disputed — use 70%)*
- **Scrap and rework run a median ~5.0% of COGS** *(APQC benchmark, n=4,230 companies)*. Cost of poor quality is **10–15% of revenue** for firms without a formal quality program *(ASQ)*

### Nobody sells the loop

Each step has a funded point solution — and none of them shares state with the others. The requirements tool doesn't know what the part costs. The cost tool doesn't know what the requirement was. **The design intent is lost the moment it crosses a file boundary.**

---

## Slide 4 — The ecosystem: one loop, one context

**Title as claim:** *Ideate → Specify → Generate → Verify → Optimize → Iterate. One platform, one shared design context.*

```
 ┌──────────────────────────────────────────────────────────────────┐
 │                                                                  │
 │   ① IDEATE          →   ② SPECIFY        →   ③ GENERATE          │
 │   Explore the design     Requirements,         Agentic CAD       │
 │   space. What exists?    constraints,          generation        │
 │   What do competitors    materials, budget,    (working today)   │
 │   ship? What's           manufacturing                           │
 │   patentable?            capability                              │
 │                                                                  │
 │         ↑                                            ↓           │
 │                                                                  │
 │   ⑥ ITERATE          ←   ⑤ OPTIMIZE      ←   ④ VERIFY            │
 │   Engineer refines.      Cost / material /     Dimensional,      │
 │   Platform learns.       tolerance advice.     geometric,        │
 │                          Alternative           visual            │
 │                          approaches            verification      │
 │                                                                  │
 └──────────────────────────────────────────────────────────────────┘
```

### ① Ideate
Before a part exists, understand the space. What are competitors shipping? What designs are already public or patented? What approaches exist, and what has already failed? The platform surfaces the landscape so the engineer starts informed rather than guessing.

### ② Specify
Capture requirements **as structured data**, not as a sentence in a doc. Budget ceiling. Available materials. Manufacturing processes the company can actually run. Required tolerances. Lead-time constraints.

**This is the step every other tool skips — and it's why downstream optimization is impossible today.** A cost advisor can only tell you a tolerance is expensive if someone recorded *why* that tolerance was needed.

### ③ Generate
The agentic CAD loop — working today. Clarify → chain of thought → generate → execute → inspect → vision → repair.

### ④ Verify
Dimensional and geometric inspection (volume, bounding box, face/edge counts, B-rep validity, solid check) plus rendered visual review from multiple angles. The part is measured, not eyeballed.

### ⑤ Optimize — the step nobody else can do

Because the platform holds the requirements **and** the geometry, it can advise on:

- **Alternative approaches** — *"this bracket could be cast instead of machined; higher tooling cost, 40% lower per-unit at volume"*
- **Material usage** — where mass can come out without losing stiffness, and what that saves
- **Tolerance optimization** — *"this ±0.001 mm callout drives most of your cost; ±0.005 mm satisfies the stated function"*
- **Manufacturability** — features that will be difficult, expensive, or impossible on the stated process
- **Cost / quality tradeoffs** — every option priced, every tradeoff explicit

### ⑥ Iterate
The engineer changes a parameter; the loop re-runs; the advice updates. And critically — **every decision the platform makes and advises on becomes training signal for the model.** That's the flywheel: the platform gets better at engineering *judgment*, not just at writing CadQuery.

### The strategic point

Generation is one step in a six-step loop. The defensible asset is the **shared design context** — requirements, geometry, physics and cost living in one graph.

A competitor can copy any single step. **They cannot copy a loop they don't own.**

---

## Slide 5 — Technical thesis: fine-tuned, specialized models

**Title as claim:** *Two 2026 papers show a domain fine-tuned model beats a frontier model at CAD — at a fraction of the size. We extend that to engineering judgment.*

### Left chart — code execution success rate

**Zero-to-CAD** (Autodesk Research, arXiv `2604.24479`, Apr 2026) — Table 4, on its own test set:

| Model | Success rate | Mean IoU |
|---|---|---|
| Qwen3-VL-2B, fine-tuned | **82.1%** | 0.747 |
| GPT-5.2 (High) | 72.2% | 0.485 |
| GPT-5.2 (Medium) | 71.1% | 0.495 |
| Qwen3-VL-2B, base (no fine-tune) | 6.6% | 0.184 |

A **2-billion-parameter** model beats GPT-5.2 by **9.9 points** on success and roughly doubles geometric fidelity (IoU 0.747 vs 0.485). The *same architecture* without fine-tuning scores 6.6% — **so essentially all of that capability is the fine-tune, not the architecture.**

**Say the caveat before you're asked:**
- This is **in-distribution only**. On the out-of-distribution human-designed ABC dataset, GPT-5.2 **wins** on success rate (66.2% vs 61.0%), though the fine-tuned model still leads on IoU (0.377 vs 0.344)
- Not equal-sample: the fine-tuned model was evaluated on the full 10,000-sample test set; GPT-5.2 on a random 1,000-sample subset due to API cost
- The task is **image → CadQuery**, not text → CAD
- The honest claim: *"fine-tuning closes a large gap on a 40× smaller model"* — **not** "a 2B model dominates GPT-5.2 everywhere"

### Right chart — invalidity ratio

**ProCAD** (arXiv `2602.03045`, *"Clarify Before You Draw: Proactive Agents for Robust Text-to-CAD Generation,"* ICML 2026) — on a 2,469-sample ambiguous-prompt test set:

| Configuration | Invalidity ratio |
|---|---|
| Claude Sonnet 4.5 coder + Claude clarifier | 4.8% |
| ProCAD coder + Claude clarifier | 2.3% |
| ProCAD coder + **ProCAD clarifier** | **0.9%** |

Holding the coder fixed and swapping only the clarifier takes invalidity from **2.3% → 0.9%** — a **2.6× reduction** achieved purely by resolving ambiguity *before* generation.

*(Use the matched 2.3% → 0.9% comparison. The paper's abstract cites 4.8% → 0.9%, but that swaps both agents at once. A sharp reviewer will check.)*

### What both papers say together

CAD code generation is a **domain-alignment** problem, not a knowledge problem. The model already knows a bracket needs mounting holes. It doesn't know the exact CadQuery syntax, selector semantics, and valid operation order — and that is what fine-tuning and orchestration fix.

### Where we take this further

Both papers fine-tune on **generation**. The next step is fine-tuning on **engineering decisions** — material selection, tolerance stack-up, cost modelling, DFM rules. That is the specialization the ecosystem enables, and the corpus only exists if you own the whole loop.

$$\text{Generation fine-tune} \;\longrightarrow\; \text{Engineering-judgment fine-tune}$$

**Point solutions cannot train this model, because they never see the requirements and the geometry and the cost in the same place.**

---

## Slide 6 — Solution: the agentic system

**Title as claim:** *Six stages, three feedback edges, zero silent failures.*

$$\text{CLARIFY} \to \text{ANALYZE} \to \text{GENERATE} \to \text{EXECUTE} \to \text{INSPECT} \to \text{VISION} \to \text{DELIVER}$$

Three of those stages can reject the work and force a repair:

$$\text{EXECUTE} \mid \text{INSPECT} \mid \text{VISION} \;\xrightarrow{\;\text{fail}\;}\; \text{CLASSIFY} \to \text{REPAIR} \to \text{GENERATE}$$

### 1. Clarify — the agent refuses to guess
A dedicated agent audits the prompt for under-specification and internal contradiction. If something is missing, generation halts and the user gets targeted questions. Under-specification is the cheapest failure to fix and the most expensive to find later — ProCAD's 2.6× invalidity reduction is what this buys.

In the full ecosystem, this is also where structured requirements from step ② get pulled in.

### 2. Chain of thought — not one-shot
The system plans the construction sequence before emitting code: which features, in what order, on which planes, with which selectors. CAD has strict dependency order — a fillet cannot precede the edge it rounds, a hole cannot precede the face it is cut from. **Build order is a first-class failure category, not an afterthought.**

### 3. Execute — air-gapped, always

| Control | Value |
|---|---|
| Network | `none` |
| Capabilities | `cap_drop: ALL` |
| Filesystem | read-only root, tmpfs `/tmp` |
| User | non-root |
| Memory | 1 GB |
| CPU | 1 core |
| Timeout | 30 s |
| Imports | `cadquery`, `math` only |

Model-written code never touches the host.

### 4. Inspect — dimensional and geometric
Volume, surface area, bounding box, face/edge/vertex counts, B-rep validity, solid check, centre of mass, zero-volume detection, unit sanity. **Tolerances and dimensional correctness are verified here.**

### 5. Vision — the human-eye check, automated
Multi-angle PNG renders go to a vision model that returns `PASS` or a description of what is wrong. A part that compiles and passes geometric validation but *looks wrong* still gets caught.

### 6. Repair — targeted, not blind
Failures are classified into a **19-category taxonomy** with first-match-wins priority:

> build order · wire not closed · no start point · fillet/chamfer · boolean failure · selectors · wire topology · API misuse · sandbox violations · timeouts · memory · …

Each category carries a **surgical repair hint** and the model is instructed to make the smallest possible fix. Three categories bypass the generic path entirely — vision-detected defects, geometry-inspection feedback, and missing code — and get purpose-built prompts.

### Why the loop beats one-shot

$$P(\text{success}) \;=\; 1-\prod_{i=1}^{k}\left(1-p_i\right), \qquad p_1 < p_2 < p_3, \quad k=3$$

A one-shot generator is capped by its model's first-attempt success rate $p$. Because our repairs are error-classified rather than blind, **each attempt is strictly more likely than the last.**

**The part you receive has already been executed, dimensionally verified, and visually inspected. You are not the first person to see it work.**

---

## Slide 7 — Platform

**Title as claim:** *A real CAD workspace, not a chat window that spits out files.*

- **Live agent timeline** — all 12 stages stream in real time (clarify → analyze → tee-verify → generate → syntax → execute → inspect → snapshots → dimviews → repair → vision → deliver). The reasoning is visible, not a black box
- **Interactive 3D viewport** with annotated orthographic dimensional views (top / front / side) — the same views an engineer checks by hand
- **Parameter sliders that re-execute the model.** Drag a dimension, the sandbox rebuilds, geometry updates live. **Parametric CAD, not a static mesh**
- **Inspection panel** — the full geometric verification surface, visible to the user
- **Export to STEP / STL / GLB** — STEP opens natively in SolidWorks, Fusion, NX and Creo
- **Session persistence** with full restore of geometry, parameters, chat and inspection state

**Today's feature coverage:** pillow blocks, pipe flanges with bolt circles, L-brackets, pulleys with keyways, shafts, hex bolts, electronics enclosures, swept and revolved organic shapes, and multi-body assemblies.

### Say the ceilings out loud before you're asked

- **Gears** were removed when CadQuery 2.7.0 deprecated `gearSpur`
- **Text and engraving** always fail — the container ships no fonts
- **`torus()`** produces zero-volume geometry
- **Vision review** is opt-in and requires a vision-capable provider

Naming these yourself converts your weakest slide into a credibility signal — and each is a tractable roadmap item, not an architecture problem.

---

## Slide 8 — Market

**Title as claim:** *The loop spans a ~\$49B engineering software market — and the connective layer is unowned.*

### The ceiling

| Segment | Size | Growth | Confidence |
|---|---|---|---|
| **Engineering software** (CAD + CAE + CAM + PLM + BIM + simulation) | **~\$49B (2025)** | ~9–10% CAGR | VERIFIED — Grand View \$49.0B and Mordor \$48.8B agree |
| **PLM** | ~\$40–50B | ~9% CAGR | Band across Mordor \$50.2B (2026), TBRC \$41.1B (2025), M&M \$36.6B (2026) |
| **CAE / simulation** | ~\$12–13B (2025) | 10–13% CAGR | VERIFIED — but Cambashi/IntrinSIM (bottom-up provider count) says \$7.5B |
| **Digital thread** | ~\$11–16B (2025) | ⚠️ CAGR 11.6–22.7% — **do not cite a single figure** | VERIFIED size, unusable CAGR |

### The layers we connect

- **Generative design software (narrow definition): \$340–378M (2025), 14–20% CAGR** — Grand View, IMARC and Fortune cluster tightly
  - **Required footnote:** Mordor and TBRC size the *same label* 7–13× larger by including topology optimization and services. Present the narrow number **with** the caveat
- **Materials informatics: ~\$170–210M (2025), ~18–20% CAGR** — four publishers cluster tightly. Note: this is materials *discovery* R&D, not design-stage material selection
- **MBSE: ~\$3–4.5B (2025)** — wide band, low reliability. One source's \$14.3B is a 4× outlier; discard it

### Be honest about what isn't tracked

**Manufacturing cost-estimation software, tolerance / GD&T software, DFM software, and design-space-exploration software are not tracked as standalone markets by any tier-1 analyst house.** The only numbers are report-mill estimates that contradict each other — DFM is quoted at both \$1.5B and \$3.8B for the same year, and two publishers size "Product Cost Management" 22× apart.

**Size these bottom-up from named vendors** — aPriori, Sigmetrix, DCS/3DCS, Enventive — rather than citing a figure a technical reviewer will catch.

### India

| Metric | Value | Source |
|---|---|---|
| **India ER&D market** | **\$55.7B FY25 → ~\$100B by 2030** | NASSCOM Strategic Review 2025 — strongest primary source here |
| **India CAE** | **~\$378M (2025), growing 13–16%** | MarketsandMarkets; FMI rates India the **fastest-growing country**, ahead of China (14.7%) and US (13.4%) |
| **India PLM** | ~\$436M (2025) → \$750M (2030), 11.5% CAGR | ResearchAndMarkets |
| **India CAD** | ~\$0.6B (2024), ~9% CAGR | ⚠️ Estimates vary up to 5× across publishers — **present the band** |
| **Mechanical engineering enrolments** | **236,909 (2024-25)** — 2nd largest branch after CSE | AICTE Annual Report — the world's largest engineering pipeline |
| **GCCs** | **1,700+ centres, ~1.9M professionals**; ~1,680 of ~1,750 house ER&D | PIB / NASSCOM; Deloitte–NASSCOM |
| **Engineering goods exports** | **\$116.67B FY25 (record)** | EEPC India / DGCI&S |

**India's ER&D sector overtook BPM for the first time**, becoming the country's fastest-growing tech sub-sector.

**Western OEMs already design in India** — Caterpillar's Bengaluru engineering centre runs ~3,200 engineers; Rolls-Royce has a ~700-seat centre; Sumitomo–Tech Mahindra operates a 6,000-engineer crash-simulation pool.

### Cost arbitrage

$$\frac{\text{US ME median salary}}{\text{India CAD designer salary}} \;=\; \frac{\$102{,}320}{\sim\$4{,}000\text{–}7{,}000} \;\approx\; 15\text{–}25\times$$

US median is **\$102,320** (BLS, May 2024 — primary, verbatim). India figure is **aggregator data** (Payscale, Glassdoor, AmbitionBox) — label it as an estimate. NASSCOM independently puts India's ER&D cost saving at **50–65%** vs Europe and LATAM.

### Bottom-up sizing

$$\text{TAM}_{\text{India, graduates only}} \;\approx\; 236{,}909 \times \$1{,}500 \;\approx\; \$355\text{M/yr}$$

Annual mechanical engineering graduates alone, at the Onshape-tier seat price, in one country, at one tier. Small enough to be believable, large enough to matter.

---

## Slide 9 — Competition

**Title as claim:** *Every layer has a funded player. Nobody owns the loop.*

### The point solutions — one layer each

| Layer | Company | Raised | Status |
|---|---|---|---|
| Requirements | **Flow Engineering** | ~\$31.5M (Sequoia led \$23M Series A) | Rivian deployed to 1,000+ engineers; 3-yr RV Tech (Rivian–VW JV) partnership, Jul 2026 |
| Requirements | Jama Software | acquired \$1.2B | Francisco Partners, 2024 |
| Concept / visual | **Vizcom** | \$27M Series B (Radical Ventures) | Ford, Target, Dell, New Balance |
| CAD generation | **Zoo** | ~\$10.1M ⚠️ | Own kernel + own ML model; Zoo Design Studio v1 May 2025. **No named enterprise customers.** Database figures conflict (\$5M / \$10.12M / \$35.5M) |
| CAD generation | **Adam** (YC W25) | ~\$4.6M | \$4.1M seed led by **TQ Ventures**, Oct 2025. Open-sourced CADAM — CAD-as-code via frontier models, no own model. **Now in the Onshape App Store** |
| CAD generation | **Backflip AI** | \$30M | a16z + NEA co-led, Dec 2024. Markforged founders. Relaunched Aug 2026 with a **Fusion add-in** and parametric feature trees |
| CAD generation | **Leo AI** | \$9.7M | \$5M seed led by **Flint Capital**; total \$9.7M. **The only player with named customer logos: Scania, HP, Siemens.** Integrates SolidWorks PDM, Windchill, Teamcenter |
| CAD generation | **Hestus** | \$1.5M | Free **Fusion 360** sketch plugin shipped Sept 2024. Smallest raise, most concrete shipped product |
| CAD generation | **MecAgent** | \$3M | Integrates **SolidWorks, CATIA, Fusion, Inventor, Creo**. Rides frontier model releases rather than training its own |
| CAD generation | **Macadamia** (YC W25) | \$0.5M | Design-error detection for industrial EPC teams. Very early |
| Simulation | **PhysicsX** | ~\$513M (\$2.4B valuation) | "Large Physics Models" |
| Simulation | **Neural Concept** | \$100M Series C (Goldman Sachs) | **Adding generative CAD — the closest single-vendor bridge from verification to generation** |
| Simulation | **Luminary Cloud** | ~\$115M | Joby Aviation |
| Cost / DFM | **aPriori** | ~\$122M (Vista Credit) | Carrier, Boeing, Danfoss, GE Appliances, Vestas |
| Cost / DFM | **CADDi** | \$202M (\$470M valuation) | Hitachi, Kawasaki, Subaru, Tokyo Electron |
| Manufacturing exec | **Limitless Labs** | \$27.3M | Blue Origin, Cadillac F1, Sandvik |
| Part search | **Physna / Thangs** | \$86M+ | **\$504M post-money (2021) → ~\$123M (2025) — a ~75% down round.** Reframed to part search and sourcing |

*(Meshy's ~\$400M at \$1.5B is generative 3D **assets**, not precision CAD — adjacent, not competing.)*

### Nobody's won

The precision-CAD cohort has raised **~\$59M combined** — less than Autodesk spends on R&D in a fortnight. **Only Leo AI has named customers.**

### Everyone's converging on our GTM

Adam → Onshape. Backflip → Fusion. Hestus → Fusion. MecAgent → SolidWorks/CATIA/Fusion/Inventor/Creo. Leo → PLM connectors. **Plugging into the incumbent CAD tool is the consensus** — and we arrive there with a working agentic loop.

### The window is open

Autodesk announced "Neural CAD" at AU 2025, but as of the latest independent trade reporting it is **still unshipped** — Engineering.com's assessment was that it "remains hypothetical," and that unshipped neural CAD amounts to AI washing. PTC has actually shipped (Creo 13 AI Assistant, Jun 2026; Onshape Labs with a FeatureScript MCP server, Jul 2026), but both are **assistants and code-gen paths, not a neural CAD foundation model.**

### Why nobody has closed the loop

Each player approaches from one side and stops:

- **Flow** integrates *out* to CAD but does not generate geometry
- **aPriori** sits *downstream* of a CAD model and does not create one
- **PhysicsX** verifies but does not design
- **Limitless Labs** owns CAM/CNC but nothing upstream

Incumbents have the widest bundles — Siemens spans CAD + PLM + CAE + ALM + EDA — but as **separately acquired products with AI siloed inside each.** Independent analyst Beyond PLM's assessment of the major PLM vendors: AI improves access to data inside each walled platform but "does not solve the hard problem."

### The incumbents are buying the layers, not building the loop

| Acquirer | Target | Value | Closed |
|---|---|---|---|
| Synopsys | Ansys | ~\$34.9B | Jul 2025 |
| Siemens | Altair | ~\$10B | Mar 2025 |
| Siemens | Dotmatics | \$5.1B | Jul 2025 |
| Cadence | Hexagon D&E (MSC Software) | ~\$3.18B | Feb 2026 |
| Autodesk | MaintainX | \$3.6B | announced May 2026 |
| Autodesk | Rhumbix | undisclosed | Mar 2026 |
| PTC | IncQuery Group | undisclosed | Apr 2025 |
| Dassault | Ascon Qube | undisclosed | May 2025 |

This tells you two things: **the value is real**, and **acquisition is the likely exit.**

### Name the two real risks before you're asked

1. **Project Prometheus** (Bezos co-CEO, \$6.2B raised, ~120 people, still stealth) is the one player with the capital to attempt the whole loop from scratch
2. **Incumbent absorption** is the structural risk — the M&A table shows how fast a strong point solution gets acquired

**Our answer to both:** the loop is worth more intact than any single layer is to an acquirer, and the shared design context is not separable into a bolt-on.

---

## Slide 10 — Vision: a native agent inside SolidWorks and Fusion 360

**Title as claim:** *The end goal is not a better web app. It's an agent living inside the CAD engineers already use — running the whole loop.*

```
   TODAY                    NEXT                      END GOAL
   ─────                    ────                      ────────
   Web platform      →      CAD extension      →      Native agent in
   (agentic loop            (SolidWorks /            SolidWorks, Fusion,
    working)                 Fusion add-in)           NX, Creo
```

### What this looks like

An engineer opens SolidWorks as they do today. The Chamfer add-in sits in the task pane. They type — or speak — *"make me a mounting bracket for this motor, 4 mm wall, bolt circle to match, filleted where it meets the frame."*

The agent plans the construction sequence, writes the feature tree, executes it, inspects the geometry, repairs itself, and drops a **native SolidWorks part** with a fully editable feature tree — then immediately tells them: *"at your stated volume, casting this saves 38% per unit, and this ±0.001 mm callout is driving most of your cost."*

### Why this is the right end state

- **Zero migration.** No new tool, no file conversion, no workflow to abandon. The installed base *becomes* the market rather than the obstacle
- **The agent absorbs the tedious geometry** — bolt circles, fillet chains, shells, patterns — while the engineer directs at the level of intent. Multiple independent surveys converge on engineers losing **23–33% of their time to non-value-added work** (Tech-Clarity, CoLab)
- **It is where the integrated agent becomes a daily tool.** A web app is one tab. A toolpane inside Fusion is open every single day
- **The market has already validated the direction.** Adam, Backflip, Hestus and MecAgent are all in CAD-tool integrations. Being inside the CAD tool is table stakes for enterprise distribution

### Then: our own model

The end state is a fine-tuned **CAD and engineering-judgment** model running locally in the add-in. Zero-to-CAD and ProCAD show a 2B–7B fine-tune matches or beats a frontier model on CAD tasks. That means:

- **Latency measured in a CAD session**, not a web round-trip
- **Cost per generation that fits inside a seat license**
- **A data flywheel** — every generation and every optimization decision trains the next model

### The sequencing is deliberate

$$\text{Orchestration} \;\to\; \text{The loop} \;\to\; \text{Fine-tuned model} \;\to\; \text{Native integration}$$

1. **Orchestration first** — works with any model today
2. **The loop second** — which creates the training corpus no point solution can
3. **Fine-tuned model third** — cheap and fast at scale
4. **Native integration fourth** — which makes it unavoidable

### Roadmap

| Phase | Milestone |
|---|---|
| **Now** | Web platform, six-stage agentic loop, STEP/STL/GLB export, dimensional + vision verification |
| **Next** | Requirements capture as structured data; cost / material / tolerance advisory; SolidWorks add-in and Fusion extension |
| **Then** | Fine-tuned engineering-judgment model on the accumulated loop corpus; complex assemblies and drawing generation |
| **Later** | In-add-in local model; NX and Creo; enterprise deployment for export-controlled environments |

### The bet in one line

Point solutions sell one step. **The loop is the product** — and it is the only way to generate the data to train a model that actually understands engineering judgment.

---

*End of deck.*

---
---

# APPENDIX — Verification Status (internal, not for the audience)

Every number in this deck was checked against primary sources via web research. This section records what is solid, what is caveated, and what must be fixed.

## ✅ Fully verified — safe to present

| Claim | Source |
|---|---|
| Zero-to-CAD: 82.1% vs GPT-5.2 72.2%, exact match | arXiv `2604.24479`, Table 4 — verified in full text |
| Qwen3-VL-2B is genuinely 2B params, fully fine-tuned | Model card `ADSKAILab/Zero-To-CAD-qwen-vl-2B` |
| ProCAD: 4.8% → 0.9% invalidity, exact | arXiv `2602.03045`, abstract + Table 4 |
| NASA error-cost escalation 1× → 1500× | Stecklein et al., JSC-CN-8435, NASA NTRS — primary |
| 86% of cost before design freeze; 13× late-rework multiplier | Tan, Otto & Wood, *Design Science* 2017 — peer-reviewed |
| US mechanical engineer median \$102,320 | BLS Occupational Outlook Handbook, May 2024 — primary |
| India ER&D \$55.7B FY25 → ~\$100B by 2030 | NASSCOM Strategic Review 2025 |
| India CAE ~\$378M, 13.3% CAGR | MarketsandMarkets |
| 236,909 mechanical engineering enrolments | AICTE Annual Report 2024-25 |
| 1,700+ GCCs, ~1.9M professionals | PIB / NASSCOM — primary |
| Engineering software ~\$49B (2025) | Grand View \$49.0B + Mordor \$48.8B — agree |
| 3D CAD ~\$11.5–12.5B, 5.5–7.5% CAGR | Fortune + TBRC + Mordor — cross-checked |
| Additive manufacturing \$24.2B (2025), +10.9% | Wohlers Report 2026 + ASTM — industry standard |
| Synopsys–Ansys \$34.9B closed Jul 2025 | SEC filing + Synopsys PR |
| Siemens–Altair ~\$10B closed Mar 2025 | Siemens PR |
| Cadence–Hexagon D&E ~\$3.18B closed Feb 2026 | Cadence PR |
| Flow Engineering \$23M Series A, Sequoia | Fortune exclusive + company blog |
| Limitless Labs \$20M, Dell Tech Capital + Square Peg | PRNewswire + SiliconANGLE + TFN |
| Onshape \$1,500/user/yr; Fusion \$680/yr | Official vendor pricing pages |
| CATIA \$7,560/yr | Dassault official store |

## ⚠️ Verified but requires a caveat when spoken

| Claim | The caveat |
|---|---|
| 82.1% vs 72.2% | **In-distribution only.** OOD on human-designed parts, GPT-5.2 wins (66.2% vs 61.0%). Also unequal sample sizes (10k vs 1k) and the task is image→CAD, not text→CAD |
| 4.8% → 0.9% | The abstract's comparison **swaps both agents**. Matched-coder figure is **2.3% → 0.9%** — use that |
| Generative design \$340–378M | Correct for the **narrow definition**. Mordor/TBRC size the same label 7–13× larger. Footnote it |
| CAE ~\$12–13B | Cambashi/IntrinSim's bottom-up provider count says **\$7.5B**. Analyst definitions differ |
| "70% of manufacturing cost set in design" | Widely used, but the **"80% / DARPA"** variant is academically disputed — don't use 80% |
| Tolerance cost premium 30–50% | **Vendor/practitioner estimates**, not peer-reviewed studies. Attribute as "industry estimates" |
| India CAD ~\$0.6B | Estimates vary up to 5× across publishers. Present a band |
| India salary \$4,000–7,000 | **Aggregator data** (Payscale, Glassdoor, AmbitionBox), not an official series. Label it |
| Physna down round \$504M → \$123M | From **secondaries databases** (Forge, Clay), not SEC filings |
| Digital thread \$11–16B | Size is verified; **CAGR range 11.6–22.7% is unusable** — don't cite a growth rate |

## ❌ Must fix before presenting

| Problem | Fix |
|---|---|
| **">90% cheaper inference"** | **Not found in ANY CAD paper.** Two agents fetched the full text of both Zero-to-CAD and ProCAD specifically looking for it. It appears to originate in unrelated enterprise-AI marketing. **Drop it entirely**, or measure it yourself and label it as your own measurement |
| **"It's a domain-alignment problem, not a knowledge problem"** | Not a quote from either paper. Zero-to-CAD has a thematically adjacent argument about unlocking latent design knowledge, and Autodesk has a separate "design alignment" paper (arXiv `2504.13178`) — but this exact framing is **yours**. Present it as your synthesis, not a citation |
| **Seek-CAD arXiv ID `2509.06507`** | **Wrong.** That ID is a numerical PDE paper about pipe geometry. The correct ID for Seek-CAD is **`2505.17702`** (ICLR 2026) |
| **CAD-Coder venue** | Listed as AAAI 2026 — it is **NeurIPS 2025** |
| **CADmium venue** | Listed as NeurIPS 2025 — it is **TMLR, Jan 2026** |
| **"ASQ: 12.5% of sales on rework"** | **Misattributed.** ASQ's cost of quality is **15–20% of sales**; cost of *poor* quality is 10–15% of revenue. The 12.5% figure traces to an illustrative example on a vendor site, not ASQ |
| **Cost estimation / tolerance / DFM market sizes** | **Not tracked** as standalone markets by any tier-1 house. Report-mill figures contradict each other by up to 22×. Size bottom-up from vendor revenue or say it isn't tracked |

## Papers cited — corrected reference list

| Paper | arXiv ID | Venue |
|---|---|---|
| Zero-to-CAD | `2604.24479` | preprint, Apr 2026 (Autodesk Research) |
| ProCAD — *Clarify Before You Draw* | `2602.03045` | ICML 2026 |
| CAD-Coder (CoT + geometric reward) | `2505.19713` | **NeurIPS 2025** |
| CAD-Coder (open-source VLM, MIT) | `2505.14646` | — |
| CAD-Coder (text-guided) | `2505.08686` | — |
| Text2CAD | `2409.17106` | NeurIPS 2024 Spotlight |
| CADFusion | `2501.19054` | ICML 2025 |
| CAD-GPT | `2412.19663` | AAAI 2025 |
| CAD-Llama | `2505.04481` | venue not stated on arXiv |
| CADmium | `2507.09792` | **TMLR, Jan 2026** |
| RA-CAD | `2608.05714` | preprint, Aug 2026 |
| Seek-CAD | **`2505.17702`** ✏️ | ICLR 2026 |
| DeepCAD | `2105.09492` | ICCV 2021 |
| cadrille | `2505.22914` | ICLR 2026 (Oral) |
| CADSmith | `2603.26512` | — |
| TOOLCAD | `2604.07960` | ACL 2026 |
| Text-to-CadQuery | `2505.06507` | — |
| CAD-MLLM | `2411.04954` | — |
| NURBGen | `2511.06194` | AAAI 2026 |
| STEP-LLM | `2601.12641` | DATE 2026 |
| Pointer-CAD | `2603.04337` | CVPR 2026 |
| Drawing2CAD | `2508.18733` | ACM MM 2025 |
| CADFS | `2605.01925` | CVPR 2026 |
| CADBench | `2605.10873` | — |

All 32 IDs in the source list were verified to resolve with matching titles. The only defect was the Seek-CAD ID transposition, now corrected above.

## The number that matters most

**Your own measured success rate.** The old demo script's "100% first-shot success" came from a benchmark script that hardcoded `return { success: true }` and has since been deleted. Your own changelog only ever targeted **70%**.

Run a real benchmark before presenting:

1. **Fix a 15-part suite** — mix of simple (box, cylinder), mechanical (flange, L-bracket, pulley), and hard (organic, multi-body assembly)
2. **Log first-shot success rate** per part
3. **Log post-repair success rate** after the 3-attempt loop
4. **Publish the methodology** so it can be attacked

Then present **first-shot → post-repair**. That delta is the entire thesis of this deck. A real *"62% → 91%"* is far more persuasive than a borrowed 82.1% — because it is yours, and it is reproducible, and nobody can take it away from you by asking to see the table.
