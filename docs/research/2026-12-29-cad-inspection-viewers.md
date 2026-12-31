# Open-source CAD viewers for inspection (measure / section / explode)

**Date:** 2026-12-29
**Goal:** Chamfer AI currently renders AI-generated CAD in a custom React + three.js/@react-three/fiber viewer (STL for single parts, GLB for assemblies with parts/joints/poses). We want a much stronger **inspection** experience: measure dimensions/angles/radius/thickness, cut/section planes to see inside complex parts (ideally capped/hatched), hide/isolate/opacity parts, exploded views, orthographic views, mass properties. Research covers open-source projects we can embed, fork, or copy code from (with license compliance).

---

## TL;DR recommendations

1. **Fastest complete inspector — MöbiusCAD (`kothf/step-viewer`) — MIT** — richest ready-made browser CAD inspection app found. TypeScript + Vite + Three.js + OpenCASCADE WASM (`occt-import-js` 7.25 MB + full `opencascade.js` beta 48 MB for exact values, staged/lazy) + `three-mesh-bvh`. Exact B-rep measurements with snapping, smart measure, up to 3 section planes with solid stencil caps + ANSI31 hatching, section profiles DXF/SVG, measuring on the cut, exploded view, mass properties, part tree hide/isolate/opacity, display modes incl. X-ray/HLR, orthographic, PNG/PDF reports, wall-thickness/draft. Static browser build; embed via iframe (`?url=<STEP>`), or fork/port pieces. Caveat: very young/low-community (~2★, created Oct 2026, though 1,041 commits and very active), huge single app (~1,880 files), not a React component. MIT app code + LGPL-2.1 OCCT WASM notices.
2. **Best "forkable core" for our own React viewer — `ondreu/STEP-viewer` — MIT** — small, readable plugin (~51 source files) using three.js + `occt-import-js`, already has section plane with hatched stencil cap, explode, isolate, per-part transparency, orthographic, measurement tools (distance with ΔXYZ, 3-point angle, 3-point radius/diameter, thickness raycast, point-face, face-face), snapping, pinned annotations, PNG. Downside: mesh-approximate measurements, no mass properties, coupled to Obsidian glue (MIT, `ViewerController.ts` ~2,460 lines; measurement/section modules modular). Great code reference + small fork base; exact values can come from our backend OCP.
3. **AI/code-native viewer — Plynth (`Pharkie/plynth`) — MIT** — single HTML page + tiny Node server; reads `assembly.glb` + `viewer.json` (+ optional `surfaces.json` for exact CAD measures). Section with open/solid/hatched caps, face-aware measure, explode, motion bar, clash detection (incl. during motion), isolate/hide, orthographic, print plates. No OCCT WASM (three.js only) → light; STEP direct needs external converter (Dutchman+SolidCraft); exact CAD measure needs `surfaces.json` one-primitive-per-face. Best if we want an AI-native inspection workspace driven by our GLB + design JSON, but server-coupled.
4. **Keep our viewer + add exact kernel — hybrid (recommended architecture, subagent 2)**: keep React + three.js 0.160; add clipping planes + stencil caps + `three-mesh-bvh` picking/snapping + visibility/isolate/explode/ortho in our existing viewer; use **backend CadQuery/OCP** for exact queries (cached shapes + face/edge descriptors) so no client WASM and one geometry source of truth; lazily add **`occt-wasm`** (new OCCT V8 WASM, ~4.5 MB brotli, MIT/Apache facade + LGPL OCCT exception, explicit `sectionPlane`, `distanceBetween`, volume/area/COM/inertia, cylinder/curve data, 170+ methods) in a Web Worker only if client-side offline exact inspection becomes required. `occt-import-js` alone is tessellation only — no measure/section.
5. **Reusable component — `three-cad-viewer` (bernhard-42, MIT)** + OCP CAD Viewer ecosystem — three.js CAD viewer component with clipping planes, measurement tools, tree nav; used by CadQuery/build123d viewers (OCP CAD Viewer Apache-2.0; `ocp_viewer` Python websocket + `ocp-viewer-core` measurement backend; clipping/zebra, distance/angles, explode/animation bar, materials). Needs tessellated `Shapes` JSON + our own STEP loader/exact backend; good patterns/component but not a ready STEP inspector.

**Practical plan:** (1) Now: add an "Inspect" mode that embeds a self-hosted **MöbiusCAD** build (`?url=<short-lived same-origin STEP>`) for full STEP inspection (exact measure, section caps/hatch, explode, PDF). Keep our R3F viewer for generation loop, colors, picking, joints/pose/animation. (2) Next: port lightweight inspection features into our own viewer (clipping+stencil caps, snapping/measure, isolate/explode) using MIT code/patterns from `ondreu/STEP-viewer`, Plynth, MöbiusCAD, three-cad-viewer; use backend OCP for exact values (face/edge metadata sidecar). (3) Optional: embed Plynth-style GLB workspace + `viewer.json` for AI-native inspection; or `occt-wasm` worker for offline exact checks. **Avoid** copying AGPL (Chili3D, xeokit, bldrs Share, brepkit) or custom-license (JSKetcher) code into a closed SaaS.

---

## 1. Browser/standalone inspection apps (open source)

### 1.1 MöbiusCAD — `kothf/step-viewer` (MIT)

- **Repo:** https://github.com/kothf/step-viewer · **Live:** https://kothf.github.io/step-viewer/ (also aerocat.tech/tools/mobiuscad/)
- **License:** MIT (app code). Build ships `occt-import-js` + OpenCASCADE under **LGPL-2.1 with OCCT exception** (unmodified WASM; license files + `THIRD-PARTY-LICENSES.txt` included). No separate brand restriction found in README (has trademark note; rename for fork).
- **Stack:** TypeScript, Vite, Three.js, `three-mesh-bvh`, `occt-import-js`, `opencascade.js` (full OCCT in a Web Worker), `jsPDF`. Static PWA; no backend. Tauri desktop wrapper for Linux optional.
- **Maturity:** active — 1,041 commits, version ~1.1069, 538 source files (~16 MB src), repo ~52 MB (tests/samples included).
- **Formats:** STEP AP203/AP214/AP242, IGES, BREP; assemblies with names/colors/tree; STL/OBJ/3MF (triangles grouped into planar/curved faces for measurement); Gerber/Excellon PCB viewer too.
- **Inspection features (verified in README/code map):**
  - Exact geometry: full OCCT kernel in background worker gives exact volume/areas/edge lengths/radii/surface types; topology rebuilt from B-rep (faces/edges classified plane/cylinder/sphere, line/circle/arc).
  - Smart measure: click one entity for size, second for relation (pitch between holes, distance between parallel faces, centre-to-face, angle, shortest distance).
  - Measure tools with snapping (vertices, midpoints, circle centres, face centres, edges, faces): point-point with ΔX/ΔY/ΔZ, min distance, radius/diameter, centre-centre, hole pitch, edge/arc length with sweep, angle between edges/faces/axes + 3-point angle, point coords/normal, bbox; pinned measurements; CSV/PDF inspection report.
  - Sections: up to 3 planes (XY/YZ/XZ, on a face, through 3 points, facing view); **solid caps (stencil) with ANSI31 hatching or per-part colors**; plane gizmo, numeric offset/step/azimuth/elevation/flip; cut profile export DXF/SVG; **measuring on the cut** (snap to cut curves, exact circles); cut area per plane.
  - Exploded view following assembly hierarchy + drag single parts.
  - Mass properties (volume, mass from material presets/custom density, area, CoM, bbox).
  - Model tree: show/hide, isolate, colour/opacity per part/sub-assembly; filter by name/size/vol.
  - Display: shaded+edges, shaded, wireframe, hidden-line, X-ray; perspective/orthographic; NavCube 26 views + presets; AO; dark/light; notes with leaders; PNG 2–4×, STEP visible-only export, STL/OBJ/GLB, PDF report; STEP metadata/PMI entity counts.
- **Limits (README):** curved freeform distances are measured on tessellation (fine mesh option); planes/cylinders/circles/lines exact. AP242 PMI/GD&T listed but not drawn. Volume/mass assume closed solids (open shells flagged).
- **Integration:** `npm run package` → `dist/step-viewer/` static folder (relative URLs, any sub-path). Opens model by URL: `index.html?url=path/to/model.step` (same-origin or CORS-enabled). No documented iframe/postMessage API, but URL param + same-origin static hosting works for an embedded inspection mode; or fork and add our theme/protocol. Frontend-only; no backend needed. Browser needs good WebAssembly/WebGL; OCCT runs in Worker.
- **Caveats:** app is large/feature-rich (also has modelling, PCB, AI panels); for a fork we'd likely trim/rebrand; WASM cold start takes seconds (workers/caching mitigate). LGPL notices for WASM.

### 1.2 Plynth — `Pharkie/plynth` (MIT)

- **Repo:** https://github.com/Pharkie/plynth · npm `plynth` · **License:** MIT (three.js vendored MIT; no OCCT/WASM)
- **Stack:** single page `viewer/index.html` (~379 KB, includes JS) + small Node server (`bin/plynth`, `lib/`); Three.js 0.160 vendored; no Python kernel. ~211 commits; repo 7.2 MB.
- **Formats:** GLB, glTF, 3MF, OBJ, STL (multiple STLs); STEP/native via external `dutchman` + SolidCraft converter (optional; not needed if we feed GLB/STL).
- **Inspection features (docs/features.md):**
  - Section: X/Y/Z or click a face (plane takes face normal/position), drag arrow/numeric offset/flip; cut caps **Open / Solid (body colour) / Hatched**; cut works on exploded parts; measures on cut.
  - Measure: pick face/edge/vertex → area/length/radius/diameter/arc angle/position; pick two → exact minimum distance, centre distance, Δx/y/z, angle between; with `surfaces.json`, rows marked **CAD** use design surfaces (radii, angles, parallel-plane distance); otherwise mesh minimum.
  - Explode: slider distance + hierarchy levels (1..All), keeps hidden hidden, section/measure work on exploded parts.
  - Clashes: finds part pairs overlapping > 0.05 mm (triangles/point-in-solid), tints both, expected pairs `clash_ok`; **also sweeps viewer.json motions/joint limits** to find collisions during motion.
  - Motion bar: plays `viewer.json` motions and poses joints by hand (motions schema: what parts move/axis/limits).
  - Browser tree with eye on every row, Isolate, pick part → size/area/volume + motion buttons; parts/assembly names/labels/finishes from `viewer.json`.
  - Display: orthographic/perspective, X-ray/transparent, display modes, view cube, Home, snapshots; print plates (Bambu) optional.
  - `viewer.json` optional keys: labels, hidden, finishes, kinds, frame, home, rotate_z, surfaces, floor_z, motions, clash_ok, prints, plates, drawings, images.
- **How it runs:** `npx plynth [folder]` serves the page on localhost:8740; folder holds `assembly.glb` + `viewer.json`; page fetches `folders.json`, `viewer.json`, `assembly.glb`, etc. from Node server. URL `?isolate=<name>` supported.
- **Integration considerations:** Very aligned with our AI-generated GLB + design JSON (parts/colors/joints/motions map naturally to GLB + `viewer.json`). But viewer is a monolithic HTML app coupled to its Node server endpoints (folders.json, settings, plates, share…); to embed in our SaaS we'd fork/trim or reimplement minimal server endpoints; exact CAD measures need `surfaces.json` with one GLB primitive per CAD face + surface equations (our current xcaf GLB doesn't guarantee that, so mesh measurements unless we add it). MIT makes copying/adapting easy.

### 1.3 Yet Another CAD Viewer — `yeicor-3d/yet-another-cad-viewer` (MIT)

- **Repo:** https://github.com/yeicor-3d/yet-another-cad-viewer · **License:** MIT (Copyright 2024 Yeicor)
- **Stack:** web viewer using `@google/model-viewer`/three + OCP (Python) backend; `yacv-server` for live reload/hot reload; static deployment possible (upload viewer + models/GLB).
- **Features (README):** GLTF 2.0/model-viewer features, load multiple models, clipping planes, transparency, edge/vertex sizes, explode per model, view/interact with topological entities (faces/edges/vertices/locations), select entity + measure bbox size and distances, build123d playground in browser.
- **Limits:** measurement is basic (bbox/distances, not full angular/radius/smart measure); heavily oriented to Python OCP workflow/live server; weaker inspection depth than MöbiusCAD/Plynth.

### 1.4 Online 3D Viewer — `kovacsv/Online3DViewer` (MIT)

- **Repo:** https://github.com/kovacsv/Online3DViewer · **License:** MIT (Copyright 2023 Viktor Kovacs)
- **Stack:** Three.js-based generic web viewer; uses `occt-import-js` for STEP/IGES/BREP/FCStd; web-ifc for IFC; rhino3dm; many formats (3dm, 3ds, 3mf, amf, bim, brep, dae, fbx, fcstd, gltf, ifc, iges, step, stl, obj, off, ply, wrl). Exports some formats.
- **Inspection:** generic visualization + exploration; not focused on engineering inspection (no rich section caps/measure/explode suite). Useful as a format loader reference, not the inspection tool.

### 1.5 `ondreu/STEP-viewer` (MIT) — small forkable three.js inspector / Obsidian plugin

- **Repo:** https://github.com/ondreu/STEP-viewer · **License:** MIT (Copyright 2026 ondreu); `occt-import-js` LGPL-2.1. v1.14.0, ~11★, ~51 source files.
- **Stack:** TypeScript + three.js 0.160 + `occt-import-js` (0.0.23) + fflate; `main.js`/`manifest.json` release built for Obsidian; `ViewerController.ts` ~2,460 lines; `mountViewer` supports inline embeds and cleans up WebGL contexts (no public API).
- **Formats:** STEP (full B-rep parse, assembly hierarchy, per-face colours), FreeCAD `.FCStd`, OBJ/STL. Export selected/whole model as OBJ.
- **Features:** orbit/pan/zoom, edge display, nav cube, wireframe/transparency (global + per-part), perspective/orthographic, **section plane X/Y/Z + flip + position slider with hatched stencil cap**, **explode** top-level slider, **isolate**, hover/selection info (name, assembly path, material, bbox, approximate volume/area, colour, triangle count), resizable structure tree with visibility + click-to-frame + auto-measure bbox, **measurement tools**: distance 2 points with ΔX/Y/Z legs, 3-point angle, 3-point radius/diameter circle fit, thickness raycast, point-face, face-face; snapping to corners/edges; pinned measurements saved per file + annotations/leaders; PNG export.
- **Limits:** measurements are mesh-approximate (no exact B-rep verification); no mass properties; Obsidian persistence coupled to plugin; young (11★, Dec 2026).
- **Verdict:** best small MIT codebase to copy/port section stencil cap, measurement overlays/snapping, isolate/transparency/explode patterns into our React/three.js viewer; exact values can be verified by our backend OCP.

### 1.6 Other web viewers (smaller / reference code)

- **tegos/cad-3d-viewer** (MIT, Babylon.js + occt-import-js): drag-drop STEP/IGES/BREP; per-face picking (each B-rep face submesh), runtime exploded slider, two-point distance, assembly tree visibility/frame, PNG. Good minimal reference for exploded/per-face submesh; lacks sections/angles.
- **sslipp/cadpeek** (MIT, three.js + occt-import-js): STL/STEP/IGES/BREP/3MF/OBJ/PLY/glTF; shaded/wireframe/X-ray; section plane X/Y/Z with filled cut face; point-to-point distance; bbox/volume/area/tri count; tree hide/show; orthographic; screenshots. Good lightweight section reference.
- **xiangechen/chili3d** (AGPL-3.0, TypeScript + OCCT WASM + three.js): browser CAD for AI-assisted/parametric/direct modeling, measurement lengths/angles/volume/area, feature tree, AI assistant; **AGPL — avoid copying into proprietary SaaS** unless legal/OSS strategy.
- **aatchison/step-viewer-demo** (zero-build STEP viewer, three.js + occt-import-js) — small reference.
- **ondreu/STEP-viewer** (Obsidian plugin) — not relevant.

---

## 2. Embeddable libraries / component approach

### 2.1 three-cad-viewer — `bernhard-42/three-cad-viewer` (MIT)

- **Repo:** https://github.com/bernhard-42/three-cad-viewer · npm `three-cad-viewer` v5.2.2 · MIT.
- CAD viewer component built on three.js (deps n8ao, postprocessing, three 0.187). "WebGL-based CAD viewer built on Three.js with clipping planes, measurement tools, and tree navigation."
- Input: `Shapes` tree of tessellated geometry (`vertices`, `triangles`, `normals`, `edges`) + states (show/hide shape/edges); not a STEP loader. Provides clipping, measurement tools, tree navigation, clipping planes, materials/AO; demo/live examples.
- Ecosystem: powers **OCP CAD Viewer** (`bernhard-42/vscode-ocp-cad-viewer`, Apache-2.0) and standalone **ocp_viewer** (`bernhard-42/ocp_viewer`, Python websocket server + browser page; measurement backend `ocp-viewer-core`; features: navigation tree, clipping & zebra, distance/measurement/analysis tools, dynamic features explode + animation bar, materials/PBR studio, section? exact OCCT measurement server-side; `Cmd-C` copies coordinates). It is aimed at CadQuery/build123d/Jupyter/VS Code workflows; heavier server coupling, not a multi-tenant SaaS component.
- **Integration fit:** best "copy into our viewer" route for a unified React/three.js experience; we'd supply tessellation + edge data from OCCT (we already have OCP) and either do exact measures server-side or add a WASM kernel. More engineering than embedding MöbiusCAD/Plynth, but keeps colors/pose/joint UI in our app and lets us reuse our backend for exact B-rep queries.

#### 2.1b `three-cad-viewer` deep dive (best embeddable three.js component)

- **Repo/npm:** https://github.com/bernhard-42/three-cad-viewer · `three-cad-viewer` v5.2.2, MIT, ~410★, active Dec 2026; three 0.187 + postprocessing + n8ao. Used by OCP CAD Viewer (Apache-2.0) and standalone `ocp_viewer`.
- **Inspection set (source):**
  - Section: up to 3 clipping planes with configurable normals (`clipNormal0..2`), sliders, union/intersection mode, plane helpers, object-coloured caps; latest source adds **per-solid stencil caps with shader hatching** and a **screen-space cap outline pass** (`src/scene/clipping.ts`, `src/rendering/clip-style.ts`, `src/rendering/cap-outline.ts`).
  - Measure: built-in TS mesh backend computes length, area, volume, bbox, min/center distance, angle; topology-aware point/edge/face/solid selection (`src/tools/cad_tools/measure.ts`, `mesh-measure.ts`); optional external Python/OCP backend for exact B-rep results (OCP CAD Viewer path).
  - Explode tool/slider + animation; hide/isolate via tree gestures/meta-click; orthographic default + perspective toggle; transparent parts, zebra analysis, z-scale, screenshots, pinning, studio lighting.
- **Input:** `Shape`/`Shapes` meshes (vertices, triangles, normals, edges, hierarchy), states; not a STEP loader.
- **Embed:** plain TS/CSS component, no React dependency — instantiate in `useEffect` over a `<div>` ref. watch duplicate `three` version (0.187 vs our 0.160) / bundle size. Caps are screen-space stencil, not real geometry; measure/export of cuts needs backend OCCT/Manifold.

### 2.1c `earthtojake/text-to-cad` viewer (`@cad/ui` + `@cad/core`) — best AI-CAD viewer reference (MIT, ~29.5k★)

- Custom **React + three.js 0.187** viewer (not R3F), `three-mesh-bvh`, `meshoptimizer`, WebGLRenderer with shared OffscreenCanvas views. `packages/ui` and `packages/core` are `"private": true` — copy/fork source, not npm-installable. Coupled to their engine `.xbf` topology data + build123d/OCCT backend.
- **Inspection features (source):**
  - **Measure (strong):** vertex/edge/face/free-point snapping; pair readings: perpendicular distance, center-to-center, angle between planar faces/edges, shortest distance; single entity: length/area/radius. Engine/STEP entities use exact kernel facts; mesh-only files marked approximate. Overlays/cards/selection/delete/undo/clear. Files: `packages/core/src/lib/viewer/measurement.js`, `xbf/xbfMeasure.js`, `packages/ui/src/renderers/kit/tools/measure/useMeasureSession.js`.
  - **Section:** X/Y/Z clipping plane, amount slider, invert, part-colours option; **stencil-capped cross-section** (solid amber or per-part colour; no hatch). `packages/core/src/lib/viewer/sectionCaps.js`, `clipPlane.js`.
  - **Explode:** automatic hierarchical radial explode (up to 3 levels, collision-relief passes, 0–1 slider). `explodedView.js`, `sceneExplode.js`.
  - Hide/show parts, isolate subtree; orthographic default + perspective toggle; view cube; part/subassembly size/volume/mass cards; no inertia panel.
- **Reuse:** best MIT source modules for our R3F viewer: stencil-caps, entity-pair measurement vocabulary (with explicit `approximate` flag), auto-explode. The `.xbf` pattern (mesh + topology + exact facts in one payload) mirrors what we should emit from CadQuery/OCP.

### 2.1d Zoo / KittyCAD Design Studio (`KittyCAD/modeling-app`, MIT, ~1.39k★)

- React 19 + Tailwind + XState app; **geometry engine is a hosted Zoo service (not open source)**; current source has a local three.js WebGPURenderer/TSL renderer with WebGL fallback, edge renderer, integer-ID picking; KCL compiler crates open.
- Inspection: edge length / two-entity distance (3D, X/Y/Z) in source (some engine endpoints fall back), face area, body details; Physical Analysis (volume, surface area, mass, CoM); ortho; hide via bodies pane. **No clipping section, explode, or isolate found** in open-source tree. Good React CAD UX reference only.

### 2.1e Speckle Viewer, ThatOpen, xeokit, other web inspection stacks

- **Speckle Viewer** (`@speckle/viewer` 2.20.0-alpha, Apache-2.0, three 0.140 + BVH): `SectionTool` 6-plane clipping box with gizmo (outline only, no cap fill), `MeasurementsExtension` (point, point-to-point, perpendicular, area with vertex snap), `ExplodeExtension` radial, `FilteringExtension` hide/isolate, ortho/perspective, BCF views. Installable but Speckle object/batching model adaptation needed; older three.
- **ThatOpen engine_components** (MIT, 796★, three.js + web-ifc MPL-2.0): Clipper (arbitrary clipping + gizmo), **ClipStyler** real clipped fills/outlines from Fragments worker (by classifier, no hatch), Hider (hide/isolate), OrthoPerspectiveCamera, measurements length/area/volume/angle; BIM/Fragments-oriented, no built-in explode found.
- **xeokit-sdk** (AGPL-3.0/commercial, 980★): strongest **real cut geometry** — `SectionCaps.js` intersects plane with mesh edges → contour chains → Earcut triangulation with holes → cap mesh (pickable/measurable), `SectionPlanesPlugin` (multiple arbitrary planes/gizmo/BCF), Distance/Angle measurement plugins, ortho/NavCube. AGPL prevents copying into closed product without commercial licence; study `SectionCaps.js` pattern only.
- **Online3DViewer** (MIT, 3.8k★): current source has measurement (point-point distance, parallel-face distance, face-normal angle), isolate/de-isolate, ortho/perspective, embedded iframe API; **no integrated section/clipping UI or explode** (only sandbox clipping example). Fallback for multi-format viewing only.
- **Yet Another CAD Viewer** (MIT, 155★): clipping planes, per-model explode, transparency, face/edge/vertex selection, bbox/distance measure, hot reload; Python OCP backend; less inspection depth.
- **replicad studio** (MIT): R3F + three 0.185; ortho default, face/edge selection, labels, **single clipping plane with stencil cap** (`ClipPlane.jsx`); no full measurement UI/explode/isolate. `measureShape.ts` shows exact `BRepGProp`/`BRepExtrema` calls.
- **Cascade Studio** (MIT, 1.5k★): viewer is plain three.js, no section/explode/measure UI; `cascade-core` (OCCT 8 WASM worker) reusable only.
- **CADAM** (GPL-3.0), **Chili3D** (AGPL-3.0), **CADmium** (Elastic 2.0, archived) — copyleft/restrictive; avoid copying.
- **OCP CAD Viewer** (Apache-2.0, 433★) + `ocp_viewer` (7★): VS Code/Python websocket server + three-cad-viewer frontend; exact measurements through Python `ocp-viewer-core` backend; clipping/zebra, analysis, explode/animation bar, materials. Validates "three-cad-viewer + Python OCCT measurement backend" architecture.

## 2.2 OCCT WASM kernels / loaders

| Library | License | Size | What it gives | Fit |
|---|---|---|---|---|
| **occt-wasm** (`andymai/occt-wasm`) | `(MIT OR Apache-2.0) AND LGPL-2.1-only WITH OCCT-exception-1.0` | ~4.5 MB brotli (~20.6 MB raw) | OCCT V8 in WASM; 170+ methods; `OcctWorker`; STEP/STL/glTF/BREP (no IGES); `sectionPlane`/`section`, `distanceBetween`, volume/area/length/COM/inertia/bbox, cylinder/curve/normal/curvature, tessellate/wireframe/ray; no renderer/UI. Vue 5.31.0 (Dec 28 2026), 86★, 619 commits. SIMD + wasm-exceptions required. | **Best modern client-side exact kernel** if we need in-browser exact measure/section; pair with our three.js viewer + own UI. |
| **occt-import-js** (`kovacsv`) | LGPL-2.1 | 7.25 MB WASM | STEP/IGES/BREP → triangulated JSON; hierarchy, names, colours, `brep_faces` triangle ranges; no analytic params/measure/section. | Lightweight STEP-to-mesh loader; pair with backend OCP or occt-wasm. |
| **libcascade** (`taucad/opencascade.js`) | LGPL-2.1 WITH OCCT exception | ~40.8 MB WASM (install 132 MB) | Formal successor to opencascade.js: full low-level OCCT bindings; v3.1.0 Oct 2026; 17★; you write wrappers. | Only if occt-wasm lacks a needed API. |
| **opencascade.js** (donalffons legacy) | LGPL-2.1 | 48–63 MB WASM | Full OCCT 7.x bindings; pinned beta by MöbiusCAD; last push Aug 2023 (legacy). | Don't start new work; MöbiusCAD uses it. |
| **replicad** (`sgenoud/replicad`) | MIT wrapper + LGPL kernel | 21.9 MB kernel WASM | Code-CAD OCCT: STEP import/export, STL; `measureVolume/Area/Length/DistanceBetween`, `cutPlane`, bbox/CoM; thin inspection helpers, no angle/radius high-level; 747★ active. | If we also want browser-side modeling; heavier than occt-wasm. |
| **Cascade Studio / cascade-core** (`zalo/CascadeStudio`) | MIT | 20.3 MB WASM | Browser code-CAD IDE on OCCT 8; volume/area/CoM scripting only; 1.5k★; active Oct 2026. | Modeling IDE/engine; not an inspector. |

- **three-mesh-bvh** (MIT, 3.7k★, 2.65 MB, latest 0.10.1) — accelerated raycast/closest-point/shapecast; use for face/edge picking and snapping. **three-bvh-csg** (MIT) is mesh CSG only; latest needs three ≥0.179 (we're on 0.160) — avoid using CSG to fake section caps.
- **three.js clipping planes + stencil caps** — `renderer.localClippingEnabled`, `material.clippingPlanes`; solid caps via stencil buffer (three.js `webgl_clipping_stencil` example). Caps are a render trick requiring watertight meshes; exact cut curves/area need OCP or occt-wasm.
- **@react-three/drei** (MIT, v10.7.9) has `<Bvh>`, `<GizmoHelper>`, `<Html>`, `<Line>`, `<Outlines>`, `<Bounds>` but no clipping/measurement component — those stay custom.
- **Backend CadQuery/OCP** — already installed (OCP/OCCT 7.9 in venv). Exposes Volume/Area/Center/BoundingBox/distance; use OCP directly for `BRepAlgoAPI_Section`, `BRepGProp`, `BRepExtrema_DistShapeShape`, `BRepAdaptor_Surface/Curve`, angles, radii, thickness, cut areas. **Lowest licensing friction**: no LGPL binary shipped to the client. `trimesh` (MIT) is a mesh-only fallback for STL/GLB sections/measure.

---

## 2.3 Capped-section implementations (three.js / WebGL) & real cuts

| Approach | Source / license | How it works | Best use |
|---|---|---|---|
| three.js stencil example | threejs.org/examples/webgl_clipping_stencil.html (MIT) | Back-face increment / front-face decrement stencil passes, draw plane where stencil ≠ 0 | Minimal learning reference |
| **three-cad-viewer clipping stack** | `three-cad-viewer` `clipping.ts`, `clip-style.ts`, `cap-outline.ts` (MIT) | Per-solid stencil + cap quad; pixel-stable shader hatch, alternating per-solid patterns; screen-space ID pass for cut/cap outlines; cap culling budget | **Best visual capped section** for our viewer |
| **text-to-cad `sectionCaps.js`** | `earthtojake/text-to-cad` `packages/core/src/lib/viewer/sectionCaps.js` (MIT) | Per-mesh stencil under each display mesh; one fill quad writes stencil back to 0 via Replace → no full-screen clear per part; per-part coloured caps | Simpler robust per-part caps for R3F; no hatch |
| xeokit `SectionCaps.js` | AGPL-3.0 (study only) | Real cut geometry: edge/plane intersections → contour chains → Earcut (holes) → cap mesh with material/normals/UVs | Real pickable/measurable caps pattern |
| ThatOpen `ClipStyler` | MIT | Real clipped fills/outlines via Fragments worker; classifier styles | Architecture reference |
| **Manifold** (`elalish/manifold`, Apache-2.0, 2.6k★) | Apache-2.0 | Robust manifold CSG: `splitByPlane`, `trimByPlane`, `slice`, `getMesh`, `volume`, `surfaceArea`, `boundingBox` | **Best real half-space cut/cap** for watertight mesh cuts/exports |
| three-bvh-csg (MIT) | MIT, 974★ | BVH CSG (`SUBTRACTION`, `INTERSECTION`, `HOLLOW_*`); output may not be fully 2-manifold (README recommends Manifold for robust CAD); latest needs three ≥0.179 | Prototype CSG only |
| three-mesh-bvh (MIT) | MIT, 3.7k★ | Accelerated raycast/closest-point; not a capping lib | Picking/snapping |

Practical: **visual section → stencil caps** (three-cad-viewer stack or text-to-cad sectionCaps); **measured/exported section → backend CadQuery/OCP exact half-space cut** (or Manifold `trimByPlane` for mesh halves); **cut area / cut-body mass props → compute on backend cut solid**; **picking on caps** → stencil caps aren't geometry (ray→section-plane intersection) or use real capped meshes.

## 3. Desktop open-source CAD viewers (inspection-rich, not web-embeddable)

| Project | License | Stack | Relevant inspection features | Fit |
|---|---|---|---|---|
| **Mayo** (`fougue/mayo`) | **BSD-2-Clause** | C++ Qt + OpenCascade | 3D clip planes with configurable capping, 3D exploding of model tree, measure tools (circles, angles, lengths…), show/hide parts, converter CLI, formats STEP/IGES/BREP/STL/OBJ/glTF etc.; ~2.4k stars, active | Excellent desktop inspection reference; could use CLI/headless or fork, but not browser-embeddable; GPL-free (BSD) so code snippets reusable. |
| **F3D** (`f3d-app/f3d`) | **BSD-3-Clause** | C++ VTK | Fast minimalist viewer; many formats incl STEP via OCCT; CLI/thumbnails/animations/commands; light on CAD measurement/section depth | Useful optional desktop/CLI viewer, not rich inspection UI. |
| **FreeCAD** | LGPL-2.1-or-later | C++ Qt + OCCT | Full CAD; 1.0 Measure (distance/angle/length/area/radius), Mass Properties (volume/area/COM/inertia/mass), clipping plane, persistent section cut, Part Section, assembly exploded views, headless `FreeCADCmd`/Python API; 37k★, active | Too heavy; not viewer-only; not embeddable in main web UI. Third-party `freecad-web` runs full app in wasm64/JSPI (~115 MB first load, Chrome/Edge 137+ etc.) — power-user sidecar only. |
| **Salome** | LGPL-2.1 | C++ Qt + VTK + OCCT | point/distance/angle/bbox/COM/inertia/volume/area measurement, clipping, hide/show; no general assembly-explode; Python API/batch | Massive CAE platform; not embeddable; low fit. |
| **gCAD3D** | GPL-3.0 | C/C++ GTK + OpenGL, own kernel | STEP import/export, point/angle measures, hide/show/transparency; no clip-plane inspector | GPL blocks proprietary reuse; desktop only. |
| **BRL-CAD** | LGPL core + BSD/public domain parts | C/C++ Tcl Qt, own kernel | `gqa` volume/mass/centroid/inertia/area/bbox; limited STEP via step-g | Wrong architecture; desktop. |
| **OpenSCAD** | GPL-2.0 | C++ Qt/CLI | mesh only, no STEP/B-rep; no built-in inspection | Irrelevant. |
| **SolveSpace** | GPL-3.0 | C++ GTK/Qt, own NURBS | STEP export only, no import; basic measure; experimental web build | Not a STEP inspector. |
| **KiCad 3D Viewer** | GPL-3.0 | C++ Qt + OCCT | PCB 3D viewer only | PCB-specific. |
| **OpenCascade CAD Assistant** | **closed-source freeware**, no source repo | C++ Qt + OCCT | STEP/IGES/BREP, assembly tree, clipping box/planes, hide/show, volume/area/centroid | UX benchmark only — cannot fork/copy. |
| **NIST SFA** | NIST disclaimer, no LICENSE file | Tcl/Tk + NIST binaries | STEP AP203/214/242 + PMI analysis; X3D viewer; clip planes; no general measure | Niche PMI analysis; binaries not in repo. |

---

## 4. Recommendation for Chamfer AI

**Subagent consensus (3 independent reviews):** no mature drop-in React/three.js B-rep inspector exists; the best paths are (a) embed/ fork complete MIT inspectors for immediate depth, and/or (b) keep our React/three.js viewer, add capped sections + measurement + explode/isolate using MIT modules, and keep exact geometry on the CadQuery/OCP backend.

1. **Now — self-hosted MöbiusCAD "Inspect" mode (fastest complete feature depth).**
   - Build/host `dist/step-viewer` as static assets under our domain (or fork + rebrand).
   - Backend exposes a short-lived same-origin STEP URL; open `.../index.html?url=<encoded step url>` in an iframe/modal/tab.
   - Immediately gives: exact B-rep measure with snapping, smart measure, up to 3 capped/hatched sections, measure-on-cut, cut profile DXF/SVG, explode, hide/isolate/opacity, ortho/X-ray, mass properties, PDF/CSV reports.
   - Keep our R3F viewer for generation loop/colors/pose/joints and add "Inspect" button.
   - Compliance: MIT + LGPL-2.1 OCCT/opencascade.js notices (unmodified WASM); rebrand if forked. Caveats: young project (~2★, Oct 2026), huge app, 7.25 MB + 48 MB staged WASM.

2. **Best integrated path — `three-cad-viewer` (MIT) inside our React app + backend exact facts.**
   - Wrap its TS/CSS component in React (`useEffect` + div ref), adapt CadQuery tessellation to its `Shape`/`Shapes` payload (vertices/triangles/normals/edges/tree). It already has 3-plane clipping with **per-solid stencil caps + shader hatching + cap outlines**, built-in mesh measurement, explode, hide/isolate, ortho, screenshots.
   - Pair with our backend OCP for exact distance/angle/radius/area/volume/COM/inertia and real cut solids (entity-pair result vocabulary from text-to-cad `measurement.js` with explicit `approximate` flag for mesh-only results). Emit a **topology sidecar** at build time (per-face triangle ranges, plane/cylinder/cone/sphere/torus descriptors, edge lines/circles/arcs, stable IDs) — like text-to-cad's `.xbf` pattern — so snapping/picking maps triangle → B-rep face/edge and common measurements are instant client-side.
   - Watch three version: component uses three 0.187 vs our 0.160 — either upgrade core viewer to 0.187 or port the MIT clipping/measure modules into our 0.160 stack.

3. **Alternative — fork small `ondreu/STEP-viewer` (MIT) patterns/modules into our viewer** for section stencil cap + hatched, snapping, measurement overlays, isolate/transparency/explode (clean ~51-file codebase; measurements mesh-approx).

4. **AI-native alternative — Plynth (MIT) style** using our GLB + generated `viewer.json` (labels/colors/motions/joints from `design.json`); section Open/Solid/Hatched caps, measure, explode, clashes including motion sweep, motion bar. Mesh measures work; exact CAD measures need `surfaces.json` (one GLB primitive per CAD face) or backend OCP. Server-coupled viewer HTML; more integration than iframe MöbiusCAD.

5. **Copy patterns (MIT) into our viewer:** text-to-cad `sectionCaps.js` (simpler per-part caps), `measurement.js` (entity-pair vocabulary), `explodedView.js` (hierarchical radial explode with clearance), `three-cad-viewer` hatching/outline stack; `Manifold` (Apache-2.0) for client-side watertight cuts if needed; exclude `three-bvh-csg` for now (needs three ≥0.179, non-manifold caveat).

6. **Longer term — optional `occt-wasm` worker** (~4.5 MB br, OCCT V8, `sectionPlane`, `distanceBetween`, volume/area/COM/inertia) if server round-trips hurt UX or offline/private exact inspection is needed. Keep backend OCP as canonical; cache shapes by part revision and debounce slider/plane drags (preview visually with clipping, exact cut on release).

### Quick comparison matrix

| Option | Inspection depth | Browser embed | Effort | Stack added | License |
|---|---|---|---|---|---|
| MöbiusCAD (kothf/step-viewer) | ★★★★★ (exact B-rep, 3 section caps+hatch, measure on cut, explode, mass, PDF) | iframe/static URL (`?url=`) or fork | Low (embed) / Medium (fork) | OCCT WASM 7.25+48 MB (LGPL) | MIT app |
| three-cad-viewer + backend OCP | ★★★★☆ (3-plane caps+shader hatch, measure, explode, isolate, ortho; exact via backend) | component in our React/three app | Medium | three component (three 0.187) | MIT |
| Plynth | ★★★★☆ (mesh CAD-via-surfaces, section caps/hatch, motion, clashes, explode) | fork/embed (server-coupled) | Medium | three.js only | MIT |
| ondreu/STEP-viewer | ★★★☆☆ (section cap/hatch, measure mesh-approx, isolate, explode; small codebase) | fork/modules | Medium | three 0.160 + occt-import-js | MIT |
| text-to-cad viewer (@cad/ui) | ★★★★☆ (exact measure, stencil caps part-colour, auto-explode, isolate, ortho) | copy source (private pkg, engine-coupled) | Medium-High | React + three 0.187 + BVH | MIT |
| occt-wasm (kernel only) | exact measure/section primitives, no UI | Worker in our viewer | Medium | 4.5 MB br WASM | MIT/Apache + LGPL OCCT exception |
| Yet Another CAD Viewer | ★★☆☆☆ (clip/explode/basic measure) | static viewer + Python server | Medium | three.js/model-viewer + OCP WASM | MIT |
| Mayo | ★★★★☆ desktop | no (desktop) | n/a | Qt/OCCT | BSD-2 |
| Chili3D | full CAD + AI | yes | high / AGPL caution | OCCT WASM + three | AGPL-3.0 |
| zoo modeling-app | edge length/distance/physical analysis; no section/explode | React app (hosted engine) | n/a | React/WebGPU/Rust/WASM | MIT app |

---

## 5. Sources

- MöbiusCAD: https://github.com/kothf/step-viewer (README, CLAUDE.md code map, LICENSE) · live https://kothf.github.io/step-viewer/
- Plynth: https://github.com/Pharkie/plynth (README, docs/features.md, docs/file-formats.md, docs/comparison.md, viewer/) · npm `plynth`
- three-cad-viewer: https://github.com/bernhard-42/three-cad-viewer (README, package.json, LICENSE) · OCP CAD Viewer https://github.com/bernhard-42/vscode-ocp-cad-viewer · standalone ocp_viewer https://github.com/bernhard-42/ocp_viewer · docs https://bernhard-42.github.io/ocp_viewer_docs
- Yet Another CAD Viewer: https://github.com/yeicor-3d/yet-another-cad-viewer
- Online 3D Viewer: https://github.com/kovacsv/Online3DViewer
- Mayo: https://github.com/fougue/mayo
- F3D: https://github.com/f3d-app/f3d
- Chili3D: https://github.com/xiangechen/chili3d (AGPL-3.0)
- tegos/cad-3d-viewer: https://github.com/tegos/cad-3d-viewer
- sslipp/cadpeek: https://github.com/sslipp/cadpeek
- `ondreu/STEP-viewer`: https://github.com/ondreu/STEP-viewer (MIT, Obsidian plugin, section caps/measure/isolate/explode)
- occt-import-js: https://github.com/kovacsv/occt-import-js (LGPL-2.1) · opencascade.js: https://github.com/donalffons/opencascade.js (LGPL-2.1; legacy) · libcascade: https://github.com/taucad/opencascade.js (LGPL-2.1 with OCCT exception) · occt-wasm: https://github.com/andymai/occt-wasm · replicad: https://github.com/sgenoud/replicad (MIT) · Cascade Studio: https://github.com/zalo/CascadeStudio (MIT)
- three.js clipping stencil example: https://threejs.org/examples/webgl_clipping_stencil.html · three-mesh-bvh: https://github.com/gkjohnson/three-mesh-bvh · three-bvh-csg: https://github.com/gkjohnson/three-bvh-csg
- trimesh: https://github.com/mikedh/trimesh · CadQuery: https://github.com/CadQuery/cadquery · build123d: https://github.com/build123d/build123d
- AGPL caution projects: Chili3D https://github.com/xiangechen/chili3d (AGPL-3.0), xeokit https://github.com/xeokit/xeokit-sdk (AGPL-3.0/commercial), bldrs Share https://github.com/bldrs-ai/Share (AGPL-3.0), brepkit (AGPL/commercial), JSKetcher (custom licence), CADAM https://github.com/Adam-CAD/CADAM (GPL-3.0), CADmium (Elastic 2.0, archived)
- text-to-cad viewer: https://github.com/earthtojake/text-to-cad/tree/main/packages/ui (README, cad-renderer.md) · sectionCaps.js / clipPlane.js / measurement.js / xbfMeasure.js / explodedView.js / sceneExplode.js (MIT, private packages)
- three-cad-viewer deep files: clipping.ts, clip-style.ts, cap-outline.ts, mesh-measure.ts, measure.ts (MIT)
- Zoo Design Studio: https://github.com/KittyCAD/modeling-app (MIT app; hosted geometry engine not open source) · measurementCapabilities.ts / PhysicalAnalysisToolView.tsx / LocalRenderer.ts
- Speckle Viewer: https://github.com/specklesystems/speckle-server/tree/main/packages/viewer (Apache-2.0) · SectionTool.ts / ExplodeExtension.ts / FilteringExtension.ts
- ThatOpen engine_components: https://github.com/ThatOpen/engine_components (MIT) · Clipper / ClipStyler / Hider
- Manifold: https://github.com/elalish/manifold (Apache-2.0) · three-bvh-csg: https://github.com/gkjohnson/three-bvh-csg (MIT)
- replicad studio ClipPlane.jsx / measureShape.ts (MIT) · Cascade Studio CascadeView.js / cascade-core (MIT) · OCP CAD Viewer https://github.com/bernhard-42/vscode-ocp-cad-viewer (Apache-2.0) · ocp_viewer https://github.com/bernhard-42/ocp_viewer
