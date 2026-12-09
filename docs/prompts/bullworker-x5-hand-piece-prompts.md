# CAD generation prompts — Bullworker X5 hand piece (hollow grip shell)

Source: 8 photographs (`IMG-20260924-WA0061…0068.jpg`) + owner identification from the repair
thread. Target agent: the VibeCAD / ChamferAI chat (CadQuery backend,
`backend/ai-server/src/skills/chamfer-cad/SKILL.md`).

> Supersedes `trekking-pole-grip-prompts.md`, which mis-identified this part as a trekking-pole
> grip. It is **not** a trekking pole.

---

## 1. Identification — confirmed

**The part is the HAND PIECE (handle / grip shell) of a BULLWORKER X5 spring isometric exerciser.**
Owner's words: *"The ends plate with pulleys [goes] into the hollow cylindrical hand piece. My end
plates are OK….. just need the 3cylinder."* The hand piece shattered; the end plates are intact.

Authority for the geometry is the original patent **US4290600A, "Push-pull physical exercising
device", Gert F. Kölbel, filed 1977, granted 1981, assignee Reeves International** — the X5 design.
Quoted verbatim from the patent description:

| Patent text | Meaning |
| :--- | :--- |
| *"Each end tube 33 is integral with the main part of its associated handle 31 formed by two outer side walls 34, 35 and connecting ribs 36, and end of each handle is closed by a separately fabricated end plate 37."* | The handle shell is **thin side walls joined by ribs**, closed at the outer end by a separate plate |
| *"The sides of the handles are open thus effectively defining grooves to accommodate the rollers and tension elements."* | The **open side windows** in the shell are the strap/roller grooves |
| *"The end plate 37 has an inwardly projecting annulus 44 with an outwardly turned lip 45 so that is a push fit in the annulus 41 with the lip engaging over the shoulder 43 to retain it."* | The plate is a **push-fit with a snap lip** into the tube's turned-in end |
| *"The end plate 37 is also formed with bearing parts 47 which are a push fit between the side walls 34, 35 of the handles."* | The plate's bearing blocks push-fit **between internal flats** in the shell — the anti-rotation feature |
| *"These bearing parts carry pins 48 on which are rotatably mounted rollers 50."* | Two rollers per handle |
| *"a cruciform sectioned spring guide 51 has a disc 52 … from the outer side of which projects a boss 53 which is a push fit in the annulus 44"* | **Cruciform (plus-section) spring guide** — this explains the square-plus aperture seen in photo WA0066 |
| *"A grip surface, as seen at 63, is provided on the exterior surface of the tubes 33 … The serrated exterior of the tubes extends for example for a 17 cm length of each tube"* | **Grip region ≈ 170 mm long** — the one real published length anchor |
| *"said handles receiving therewithin said extended portions of said central tube"* | The hollow interior must clear the central tube at full compression |

The photographed parts map cleanly onto this:

| Photo | Part |
| :--- | :--- |
| WA0061 | Hand piece side elevation: ribbed body + flared inner rim, chrome tube emerging through it, printed scale on the tube |
| WA0063 | The hand piece, shattered and taped; embossed branding on the grip band |
| WA0064 / WA0065 | Hand piece in hand / whole handle assembly with the end plate fitted at the outer end |
| WA0068 | Axial close-up of the flared inner rim, tube passing through the throat |
| WA0062 / WA0067 | **End plate with pulleys (37)** — the part the owner says is OK |
| WA0066 | Open shell interior: thin wall, **two side windows**, connecting ribs, and a cruciform/square aperture |

Two corrections to record honestly:

- **The embossed slogan.** My first pass read "BUILT FOR EXTREME". A second independent pass read
  **"BULLWORKER X5" (mirrored)**. Bullworker's actual brand tagline is **"Built to last"** — "Built
  for extreme" matches no Bullworker or isometric-exerciser product anywhere. Treat the mark as
  **"BULLWORKER X5"**, and note that the mirrored reading is consistent with viewing the inner wall
  through a broken shell. Confirm with a clean photo + OCR.
- **The screws.** The two slotted countersunk screws on the end plate are almost certainly the
  owner's *repair*, matching *"Handle repaired with screws"*. Do not model them as original design
  features.

---

## 2. What exists in published data — and what does not

| Parameter | Value | Status |
| :--- | :--- | :--- |
| Grip / serrated region length | ~170 mm (17 cm) | **VERIFIED** — patent US4290600 |
| End-plate retention | push-fit lip over an internal shoulder | **VERIFIED** — patent US4290600 |
| Shell construction | two side walls + connecting ribs, open sides | **VERIFIED** — patent US4290600 |
| Spring guide section | cruciform, ≤ 20 mm bore | patent + reported (Sierra Exercise) |
| Tubes per device | 3 (central + 2 end tubes), telescoping, twist-off handles | **VERIFIED** — patent + Bullworker FAQ |
| Springs | 20 / 40 / 70 / 100 / 150 lb; max load 68 kg | **VERIFIED** — bullworker.com |
| Handle OD, bore, wall thickness, cavity ID | **not published anywhere** | must be measured |

> [!WARNING]
> No manufacturer page, service manual, spare-part listing, forum post or 3D-model repository
> publishes the hand piece's outer diameter, bore or wall thickness — and **no Bullworker handle
> model exists on Printables, Thingiverse, Cults3D, GrabCAD or MakerWorld** (only a wall hanger).
> Every millimetre in the prompts below is an estimate from photo ratios. The bar is:

$$\text{scale factor} = \frac{D_{\text{measured}}}{D_{\text{nominal}}}$$

> Measure first (section 8), then scale every number by that factor, or change the sliders
> directly after generation.

---

## 3. Design intent for the remake

This is a functional replacement for a brittle, shattered 1970s–80s moulding, so three decisions
differ from a pure cosmetic replica:

1. **The plate joint gets a fallback.** The original is a push-fit snap lip, retained by strap
   tension. On a printed part a snap lip is tolerance-critical, so the prompt also leaves material
   for 3 × M3 heat-set inserts around the outer face — use them only if the snap fit proves
   unreliable.
2. **Walls go up.** Original wall was thin enough to shatter; specify **3.0 mm minimum** and
   internal stiffening ribs (the patent's "connecting ribs", reinterpreted structurally).
3. **Print orientation matters.** Print the axis vertical so hoop stress runs along the extrusion
   roads, not across layer lines.

Suggested print settings (not part of the CAD prompt): ASA first choice, PETG budget, PC-ABS or
PA-CF for maximum toughness; 0.2 mm layers; ≥ 4 perimeters; 100 % infill at the outer-end seat;
axis vertical with a brim; print a tolerance coupon for the bore and the plate seat before the
final part.

---

## 4. PROMPT 1 — hero prompt (paste this into the chat)

```text
Design the black plastic hand piece (grip shell) of a Bullworker X5 spring isometric exerciser, as
a replacement for a shattered original. Build it as ONE closed, positive-volume solid named
`result`. All dimensions in millimetres. Put the part axis on Z with the outer end (where the end
plate with pulleys inserts) at Z = 0 and the flared inner rim at the top, and put the origin on the
axis.

ENVELOPE: overall length 175.0 mm, body outside diameter 42.0 mm, nominal wall 3.0 mm.
Assembly order: outer end (end-plate seat) -> ribbed grip band -> flared inner rim.

Build in this order: base bodies first, then every cut, then fillets and chamfers last.

A. MAIN BODY (Z = 0.0 to Z = 159.0). A hollow tube, outside diameter 42.0 mm, with a 3.0 mm wall
over the grip region. Bore it as follows, each bore concentric on the axis:
   - from the inner end (Z = 159.0) going down: a 28.8 mm diameter lead-in bore, 40.0 mm deep. This
     is the slip fit over the 28 mm chrome end tube, with 0.4 mm of clearance. Chamfer its mouth
     1.2 mm x 45 degrees.
   - below that, open into a 36.0 mm diameter main cavity that runs from Z = 119.0 to Z = 6.0. The
     original handle must swallow the central tube and springs at full compression, so keep this
     cavity clear.
   - leave the outer 6.0 mm of length (Z = 0.0 to 6.0) at the full 42.0 mm outside diameter.

B. OUTER END — END-PLATE SEAT (Z = 0.0 to 45.0). The existing end plate with pulleys must insert
here and be retained, so model these features:
   B1. Counterbore the outer face: 40.0 mm diameter x 3.5 mm deep, so the end plate's outer flange
       seats flush with the outer face. Chamfer the mouth 1.0 mm x 45 degrees.
   B2. Internal mounting flats: cut two parallel flats inside the cavity at Y = +15.0 and Y = -15.0,
       30.0 mm apart, running 25.0 mm inward from Z = 3.5 to Z = 28.5. The end plate's bearing
       blocks push-fit between these, and they are what stops the plate rotating.
   B3. Retention groove: cut a circumferential internal groove 2.0 mm wide x 1.2 mm deep inside the
       cavity, centred on Z = 8.0, to receive the end plate's snap lip. Keep the outer wall full
       thickness behind it.
   B4. Side windows (the strap grooves). Cut four rectangular windows through the shell walls: two
       through the +Y wall and two through the -Y wall, so the webbing strapping runs out over the
       rollers. Each window is 20.0 mm across in X and 18.0 mm long in Z with fully rounded R9.0
       ends, through the 3.0 mm wall. Place their centres on Z = 13.0 and Z = 33.0, giving an 8.0 mm
       wide connecting rib between each pair, 4.0 mm of wall before the outer face, and 23.0 mm of
       unbroken shell before the rib band. Union the four window cutters into one tool, then cut.
   B5. Leave 3 flat pads 10.0 mm diameter on the outer face, at 120 degree spacing on a 15.0 mm
       radius bolt circle, with a flat top surface flush with the outer face, in case the snap lip
       needs backing up with three M3 heat-set inserts later. Do not drill them yet.

C. RIBBED GRIP BAND (Z = 22.0 to Z = 167.0). A field of fine circumferential ribs covering the full
360 degrees: 58 ribs, 2.5 mm pitch, each rib 1.2 mm radially proud of the 42.0 mm body, crest land
0.8 mm wide, 0.4 mm root radius. Model the whole band as ONE solid of revolution built from a
sawtooth polyline profile and union it onto the body. Do NOT generate 58 separate cutters or a
dense array. Frame the band top and bottom with a border: cut a 1.5 mm wide x 0.6 mm deep
circumferential groove at Z = 22.0 and at Z = 167.0 so the rib field sits in a defined window.

D. FLARED INNER RIM (Z = 159.0 to Z = 175.0). The rim that meets the chrome end tube, and the hand
stop. From Z = 159.0 the body flares outward and upward to a rolled rim of 54.0 mm outside diameter
at Z = 174.0, then the rim turns back inward, forming an annular mouth that necks down to a 30.4 mm
diameter throat at the top face Z = 175.0. The 28.8 mm bore must pass straight through the throat so
the 28 mm end tube emerges with clearance. Rim wall thickness 3.2 mm. Round the outer rolled edge
with an R3.0 fillet and break the rim edges 0.8 mm.

E. INTERNAL STIFFENING RIBS. Add 4 internal longitudinal ribs inside the cavity, 3.0 mm thick and
2.5 mm tall, at 90 degree spacing around the bore, running from Z = 25.0 to Z = 115.0. Union them
onto the inner wall. Fillet their roots R1.0. They carry the same structural role as the original's
connecting ribs.

F. FINISH. Break all remaining external edges 0.6 mm. Do not fillet the window edges, and never
fillet an edge shorter than twice the radius. Union everything into the single `result` solid.

Do not model: the end plate with pulleys, the rollers or their pins, the springs, the chrome tubes,
the webbing straps, the printed scale, or any moulded lettering. Do not use threads, text, torus, or
an Assembly. Declare the adjustable sizes as top-level numeric variables annotated with
# [min:step:max].
```

---

## 5. PROMPT 2 — fast, low-risk version

Use this first if the hero prompt times out, then refine with the follow-ups.

```text
Design the hollow black plastic grip shell (hand piece) of a Bullworker X5 exerciser as one closed
solid named `result`, in millimetres, axis on Z. Overall 175 mm long, 42 mm body outside diameter,
3 mm wall. Bore it from the top: a 28.8 mm diameter lead-in bore 40 mm deep as a slip fit over the
28 mm chrome end tube, opening into a 36 mm diameter cavity that runs down to within 6 mm of the
bottom. Leave the bottom 6 mm solid at full diameter and counterbore the bottom face 40 mm diameter
x 3.5 mm deep as the seat for the existing end plate. Cut two parallel internal flats 30 mm apart
inside the lower cavity, 25 mm long, so the end plate cannot rotate, and cut a 2 mm wide x 1.2 mm
deep internal groove 8 mm from the bottom face to catch its snap lip. Cut two rectangular strap
windows through each of the +Y and -Y walls, 20 mm x 18 mm with R9 rounded ends, centred at 13 mm
and 33 mm from the bottom face. Cover the upper 145 mm with a fine ribbed grip band: 58
circumferential ribs at 2.5 mm pitch, 1.2 mm tall, modelled as a single revolved sawtooth profile,
not as separate cutters. Flare the top end outward to a rolled 54 mm rim whose mouth necks back to a
30.4 mm throat so the tube passes through. Break external edges 0.6 mm.
```

---

## 6. Edit-mode follow-up prompts

| Goal | Follow-up text |
| :--- | :--- |
| Apply measured tube size | `set tube_bore to 28.2 and reduce the throat diameter to 30.0` |
| Apply measured grip diameter | `set body_od to 45.0 keeping the 3.0 mm wall, and scale the rim diameter to 57.0` |
| If the intact part has a rim notch | `cut one 8 mm wide x 5 mm deep slot into the flared rim with a 4 mm full-radius closed end` |
| Reinforce the plate joint | `drill the three 10 mm pads 4.0 mm diameter x 6 mm deep for M3 heat-set inserts` |
| Softer grip band | `change the rib pitch to 3.0 mm and rib height to 1.5 mm, and keep the same 145 mm band` |
| Deeper strap windows | `make the side windows 24 mm long in Z and move the lower pair to 16 mm from the bottom face` |
| Boss the cavity | `add 4 more internal stiffening ribs, so there are 8 ribs at 45 degree spacing` |
| Trim weight | `reduce the wall to 2.6 mm but keep 3.0 mm around the counterbore and the retention groove` |
| Fast fallback | `remove the internal stiffening ribs and the rib border grooves` |
| Verify | `report the bounding box in mm and confirm the result is one closed solid` |

---

## 7. Expected parametric sliders

| Parameter | Nominal | Suggested range | Controls |
| :--- | ---: | :--- | :--- |
| `hand_piece_length` | 175.0 | 140 : 5 : 210 | overall length |
| `body_od` | 42.0 | 34 : 0.5 : 52 | grip body outside diameter |
| `tube_bore` | 28.8 | 20 : 0.2 : 34 | slip fit over the chrome end tube |
| `lead_in_depth` | 40.0 | 20 : 5 : 70 | tube landing zone depth |
| `cavity_dia` | 36.0 | 28 : 0.5 : 46 | internal cavity |
| `wall_thickness` | 3.0 | 2.0 : 0.2 : 5.0 | shell wall |
| `rib_count` | 58 | 30 : 2 : 90 | grip ribs |
| `rib_pitch` | 2.5 | 1.5 : 0.25 : 5.0 | rib pitch |
| `rib_height` | 1.2 | 0.4 : 0.1 : 2.5 | rib height |
| `rim_od` | 54.0 | 44 : 0.5 : 66 | flared rim outside diameter |
| `rim_throat` | 30.4 | 22 : 0.2 : 38 | throat the tube passes through |
| `plate_seat_dia` | 40.0 | 30 : 0.5 : 50 | counterbore for the end plate flange |
| `plate_seat_depth` | 3.5 | 1.5 : 0.5 : 8.0 | counterbore depth |
| `flat_spacing` | 30.0 | 20 : 0.5 : 40 | across the internal mounting flats |
| `window_length` | 18.0 | 10 : 1 : 30 | strap windows, along Z |
| `snap_groove_offset` | 8.0 | 4 : 0.5 : 16 | retention groove position |

---

## 8. Measure first — the 7 numbers that set the whole model

Accuracy here comes from calipers, not from the photos. In priority order, on the intact opposite
hand piece and the intact end plate:

| # | Measure | Sets | Note |
| ---: | :--- | :--- | :--- |
| 1 | Chrome **end tube** outside diameter where the grip sits | `tube_bore` | add 0.3–0.4 mm clearance |
| 2 | End plate **outer flange** diameter and its thickness | `plate_seat_dia`, `plate_seat_depth` | the plate you already have is the master gauge |
| 3 | End plate **bearing-block width** across the push-fit faces | `flat_spacing` | plus the distance from the flange face to the snap lip |
| 4 | Grip **outside diameter** over the ribs, and the smooth body diameter | `body_od`, `rib_height` | measure both, their difference is the rib height |
| 5 | Overall hand piece length, and the rib band's start and end | `hand_piece_length`, `rib_count` | the patent's 170 mm grip region is a cross-check |
| 6 | **Cavity** inside diameter, by reaching into the intact piece | `cavity_dia` | must clear the central tube plus springs |
| 7 | Rib **pitch** — count 20 ribs and divide the span; and wall thickness at a fracture | `rib_pitch`, `wall_thickness` | a broken edge is the only true wall measurement available |

Then apply the scale factor to every other number, or edit the sliders after generation.

---

## 9. If generation fails

| Symptom | Cause | Fix |
| :--- | :--- | :--- |
| Timeout (30 s limit) | too many booleans, or 58 separate rib cutters | send `remove the internal stiffening ribs and the rib border grooves`, and restate that the rib band must be a single revolved sawtooth profile |
| Ribs came out as a dense array or are missing | profile approach not used | send `rebuild the grip band as one solid of revolution from a sawtooth polyline profile, unioned onto the body, not as separate cutters` |
| Shell came out solid | the cavity bore was skipped | send `the part must be hollow: cut the 36 mm cavity from Z = 119 down to Z = 6, leaving only the 28.8 mm lead-in bore 40 mm deep at the top` |
| Fillet error | radius ≥ half the adjacent dimension | reduce all breaks to 0.4 mm and fillet only the rim roll and the internal rib roots |
| Windows broke into the rib band | windows cut too far up | send `move both side windows down so the uppermost window ends at Z = 42.0` |
| Counterbore pierced the retention groove | seat too deep | send `make the plate seat counterbore 3.0 mm deep and keep the retention groove 2.0 mm above it` |
| Branding missing | text is unsupported in the sandbox (no fonts) | accept it, or ask for a smooth raised pad where the lettering sits |

---

## 10. Sources

- **Patent US4290600A — "Push-pull physical exercising device", Gert F. Kölbel, 1977/1981** (the X5 architecture; all interface geometry): https://patents.google.com/patent/US4290600A/en
- Patent US3268225A — the earlier Bullworker handle (two screwed halves, collar over the tube): https://patents.google.com/patent/US3268225A/en
- Bullworker FAQ — twist-off handles, spring ratings, 68 kg max load: https://www.bullworker.com/pages/frequently-asked-questions
- Bullworker X5 Pro product page — overall size and mass: https://www.bullworker.com/products/bullworker-x5-pro
- X5 overhaul walkthrough with teardown photos — "handle cap", white plastic pulleys, pulley pins, stitched strap ends: http://www.geocities.ws/jamesalbertborg/
- Bullworker X5 manual (parts identification): https://www.manualslib.com/manual/1228134/Bullworker-X5.html
- X5 Pro manual PDF — spring change procedure, "twist handle off": https://m.media-amazon.com/images/I/A1-aa5vNB1L.pdf
- Sierra Exercise — Bullworker 3 teardown, spring-guide rebuild (20 mm bore, 410/82 mm lengths): https://sierraexercise.proboards.com/thread/3240/broken-bullworker-3
- Sierra Exercise — X5 handle durability discussion, roller/strap interference: https://sierraexercise.proboards.com/thread/2554/bullworker-x5-red-on-straps
- Wikipedia — Bullworker history, size and resistance figures: https://en.wikipedia.org/wiki/Bullworker
- Heat-set insert design numbers (boss OD ≥ 2 × insert OD, M3 hole 4.0 mm, depth = insert length + 2 pitches): https://3dprintcalcs.uk/mechanical/thread-insert-calculator/ · https://insertguide.com/guides/heat-set-insert-hole-size/
- Comparable printable grip dimensions (30 mm bore, 148 mm long, 2.5 mm wall, 36 mm OD): https://makerworld.com/en/models/3128880-universal-30mm-gym-handle-replacement-grip
- Agent contract: `backend/ai-server/src/skills/chamfer-cad/SKILL.md`, `backend/cad-server/executor/src/runner.py`
