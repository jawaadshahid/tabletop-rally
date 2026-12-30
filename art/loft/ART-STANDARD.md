# Infinite Loft: art acceptance and review log

The maintainer wants the same quality as existing Ledge GP tracks **before** the
definitive device/performance pass. Every art pass must be compared with existing
tracks at driving scale, revised where it falls short, and recorded here. Passing
asset integrity checks is not visual acceptance, and visual acceptance is not a
frame-rate benchmark.

## Reference standard

Use the actual track assets and views, not the photorealistic marketing art.

| Reference inspected | Standard to carry into Loft |
| --- | --- |
| Garage Shed ([authored overview](../garage/renders/overview.png), `model_props.py`, `cartons.py`) | Believable everyday objects, rounded highlights, physical folded cardboard, labelled packaging, worn material finishes, coherent shadows and object-scale detail. |
| Home Office (`build_office_art.py`, `make_textures.py`) | Grain, pores and non-uniform boards, restrained surface contrast, material-specific roughness and relief. Its floor is an authored UV layout with staggered board ends and baked light. |
| Nursery ([actual model menu render](../../src/assets/brand/room-nursery.webp), `build_nursery_art.py`) | Readable coloured objects, gentle rounded silhouettes, contact and directional shadows, careful scale, distinct local clusters, enough empty road. |
| Kitchen ([actual model menu art](../../src/assets/brand/kitchen.webp), `art/kitchen`) and Games Room (`art/games`) | Objects make the route and create identifiable places; contrasting but harmonised colours, believable materials, directional arrows/hazards that remain legible against scenery. |

The branded room sheet was also inspected, but it is a presentation image, not a
runtime screenshot and not the visual acceptance target.

### Gate for every subsequent pass

1. **Reference:** capture the nearest accepted track under the same quality tier,
   resolution, camera scale and playing conditions. Choose references for geometry,
   material, lighting and clutter, not solely for subject.
2. **Model and material:** compare at ordinary driving distance and magnified.
   Recognisable silhouettes, appropriately softened edges, believable joints,
   physical detail, texture grain/scale, roughness and wear. No stretched labels,
   obvious low-poly artefacts, flat placeholder colours, coplanar faces or visible
   intersections. Preserve consistent scale against the same shared car model.
3. **Room composition:** compare colour palette, density, shape variation,
   coherent light direction, soft contact and cast shadows, and the sense of a
   real miniature room. Dark areas must not hide cars or hazards. Avoid repetitive
   walls of identical objects; use meaningful storage clusters, selective dust
   and unique silhouettes. Dust is cosmetic; keep packing spills distinct.
4. **Playability:** compare the driving view, both mirrored directions, entry/exit
   seams and each hazard's warning. Keep the same collision boundary, accessible
   width, camera clearance and route cues. No new invisible collision, barriers
   that look traversable, overlaps, flicker or geometry popping as sections stream.
5. **Budget:** record new compressed bytes, texture dimensions, meshes/materials,
   triangles and draw calls per repeated section; reuse authored assets and
   shared material instances. No allocations of new textures/models during the
   race. No per-object real-time lights or gratuitous shadows. Compare active
   scene and streaming backlog, GPU memory and frame pacing on physical phones
   after equivalent artwork is in place. Provisional byte ceilings are guardrails,
   not device-tested budgets.
6. **Decision:** record PASS, REVISE or BLOCKED for each item. Redo anything below
   the reference; attach before/after views. Do not roll the next art pass across
   all sections or represent visual quality as accepted if runtime comparison is
   blocked. Retain editable sources and update provenance.

## 30 Dec 2026 — pass 1: original asset reuse and representative storage scenery

### First review — REVISE

The original Loft floor was a canvas of repeated flat-colour boards and drawn
grain lines. Walls were plain boxes with decorative top textures. Against
Garage's authored cardboard and Home Office's textured wood these lacked
physical seams/bevels, material response, natural grain and object variety.
Loading two complete moving-prop GLBs for three small decorations was also
unnecessary. Retained the originals unchanged.

### Revision A — compact toys; asset-level pass only

Imported the exact original Engine, Rocking horse and die into Blender. Retained
source material assignments, vertex colours, UVs, roughness/normal maps and
shape; reduced unneeded geometry and texture resolution at Loft display size.
Exported a Loft-only GLB. Original at top, reduced at bottom:

![Original and Loft-specific toys rendered under equal lights](renders/toys-review.jpg)

The horse's small rope/mane detail and engine's chimney, wheels and painted
body remain recognisable; die geometry is unchanged. Inspected the rendered
comparison at an enlarged scale. Source models and other tracks are untouched.
The first export emitted a mesh validity warning; validation was added and the
final export did not emit that warning. Browser loading remains to be checked.

| Item | Original | Loft kit |
| --- | ---: | ---: |
| Rocking horse triangles | 16,276 | 2,764 |
| Engine triangles | 2,749 | 1,237 |
| Die triangles | 276 | 276 |
| Three visible toys combined | 19,301 | 4,277 |
| Toy download (whole source GLBs vs subset) | 1,828,352 B | 279,660 B |

Base colour texture dimensions are at most 256px, auxiliary maps 128px. Both
render and GLB metadata inspected. Toy scale/centre is prepared once at boot
rather than recomputing mesh bounds for every streamed instance.

### Revision B — REVISE; overlapping corners and uniform boxes

Reused Home Office's actual oak colour and relief maps (1024 and 512px), and
Garage Shed's folded carton generator and cardboard textures (256 and 128px).
Rendered a seed-4 Box Canyon arrangement. Wood was significantly more natural
than the greybox; carton top planes intersected at bends and repeated textures
were too uniform. **Rejected** that layout. First increased height/tint variation,
then found physical interpenetration still visible. **Rejected** the second
layout. Carton visuals now have a measured separation from their neighbours
in both mirror orientations, and a low wooden batten follows the untouched
collision boundary. The boxes themselves are not the collision rectangles at
tight corners. The batten makes the continuous driving edge visible.

### Revision C — asset review improvement; environment BLOCKED

Created a compact fabric travel case with a rounded shell, lid piping, straps,
metal corners, locks and side handle. Garage's woven fabric is reused. Three
muted finishes and occasional reused Nursery/Games toys break up the carton row.
Reused both models in **Box Canyon** and **Old Luggage**, not the remaining 18
sections. Examined Blender renders using exported GLBs and the seed-4 layout,
with shared car scale, nearly top-down orthographic camera, directional light
and ambient. Compared with Garage overview, Nursery/Kitchen model renders and
the Home Office materials. The floor now has real grain and relief and the
cases have identifiable shape/material details; the carton interpenetration
was resolved. Carton/case variation is markedly better but still not as rich
as the established tracks' full room composition.

![Box Canyon asset/layout review](renders/box-review.jpg)
![Old Luggage asset/layout review](renders/luggage-review.jpg)

These are **offline asset studies, not PlayCanvas screenshots**. Labels and toy
placement are illustrative equivalents to the runtime Canvas labels and seeded
placements; Blender casts shadows that the Loft renderer does not yet reproduce.
Current in-game art acceptance is **blocked**: the cloud browser reports WebGL2
unavailable, and local Chromium is unavailable. Do not mark this pass as having
matched the existing tracks in-game. The remaining gaps are directional lighting,
grounded shadows on all props, dust/age and environmental storytelling, visual
hazard/deck treatment, bent floor/board ends and seams, and the other 18 sections.
Keep the PR draft. Continue iterative representative passes rather than
promoting unfinished artwork across all areas.

Asset sizes: finish kit 293,132 B (one floor, 360-triangle carton, 1,228-triangle
case; 2/3 material primitives per carton/case) and toy kit 279,660 B, total
572,792 B vs 1,828,352 B for previous two borrowed GLBs (68.7% smaller transfer
for this subset, even with new finishes). This is not an FPS or GPU memory
measurement. More decorative instances, rail meshes and shadow/sticker draws
may increase draw calls, so do not assume the reduced bytes improve frame
pacing. All textures are shared; the cropped joist approaches reuse the exact
floor maps with UV offsets instead of generating two extra textures.
The new assets have no paid resources, downloads from external services,
licence changes, tracking or production deployment. If unsuitable, revert this
art commit; old source models were not changed.

Checks: asset GLB integrity, triangle/byte guardrails, no intersecting carton/case
footprints for Box Canyon and Old Luggage across 100 seeds each, TypeScript and
Vite build. Those are engineering smoke checks, not the requested device
benchmark. No new gameplay/performance tests run for this art pass.

## Reproducing the studies

Run from repository root with Blender 4.3+:
```sh
blender -b -t 2 --python art/loft/build_storage_toys.py
blender -b -t 2 --python art/loft/build_storage_finishes.py
blender -b -t 4 --python art/loft/review_toys.py
blender -b -t 4 --python art/loft/review_box.py -- box
blender -b -t 4 --python art/loft/review_box.py -- luggage
```
The studies write PNGs to /tmp. Exported GLBs go into src/assets/loft. Build scripts
use original repository-owned art only. Runtime compare `/loft.html?section=box&seed=4`
and `/loft.html?section=luggage&seed=4` in both directions against actual Garage,
Home Office, Nursery and Games Room on a WebGL2-capable desktop and phone.
Keep the same viewport and scale; compare scene lighting and frame pacing only
after the art gate is met. The first follow-up should be a distinct segment with
attic lighting, selective dust and varied contextual storage, not a broad rollout
of this kit as final scenery.

## Optional browser artwork review

Use the [optional WebGL2 browser capture](../../docs/webgl2-art-review.md) if
local graphics support is unavailable. It provides actual game frames from
selected reference tracks and both orientations of the representative Loft
storage sections. Review each screenshot and capture repeatable before/after
evidence; the workflow remains optional, not a merge prerequisite. Software
rendering is not evidence of physical-phone FPS or touch responsiveness.

## 30 Dec 2026 — pass 1 runtime review: REVISE

Actual PlayCanvas/WebGL2 frames are now available from the
[optional runner (run 52810425966)](https://github.com/jawaadshahid/tabletop-rally/actions/runs/52810425966),
commit `fdfc2349e26be244702df6c4496577f81e8a3855`, Chrome 158 ANGLE SwiftShader.
All nine render probes completed, with actual draw calls, four seeded Loft
mid-section views and four streamed crossings. Reviewed each representative
orientation plus the crossing into missing planks and jump/bypass. The
Garage reference was darkened by the start gate; Nursery was blank at the
chosen location, so neither counts as valid artwork evidence. Repaired the
capture workflow to dismiss the gate and reject nearly uniform frames.

| Item | Runtime comparison against Home Office, Games Room, Kitchen | Decision |
| --- | --- | --- |
| Surface detail | Oak grain reads well at driving distance, but boards are unusually wide, span the entire section and lack aged seams. | REVISE |
| Prop silhouette/material | Folded cartons, canvas cases and small toys read clearly, but the repeated row dominates the composition. | REVISE |
| Lighting | Ground shadows lack the convincing directional depth of the baked reference tracks. | REVISE |
| Scene construction | Clear road, but crossing to other hazard sections reveals flat, oversized labels and primitive ramps/hole rectangles. | REVISE |
| Browser framing | Render canvas was 960×480 inside a 960×540 viewport; the default intrinsic canvas aspect ratio did not match the negotiated shared view. | REVISE |
| Crossings | All four sampled autopilot crossings rendered; this is not a clearance or device-performance benchmark. | Smoke pass |

## Pass 2 — representative storage, aged floor and directional depth (under review)

Keep the first runtime frames as before evidence. Narrow the real wood boards,
add staggered end joints, restrained dust and nail impressions through one
shared transparent overlay, use a warmer key with reduced ambient lighting,
improve the existing single shared contact/cast decal, and add two new
compact silhouettes (open slatted crate with folded cloth and a stack of
hardback books). Vary grouped storage regularly; stack a small parcel back
from the driving edge on selected boxes. Existing collider footprints, route
and simulation are untouched. Correct the canvas fill mode so the camera
viewport and canvas match. Render both mirrored representative storage scenes
again before accepting or expanding. This pass is not yet visually approved.

### Pass 2 runtime comparison — REVISE

[Run 52811685690](https://github.com/jawaadshahid/tabletop-rally/actions/runs/52811685690),
commit `9525a5a14412c6f2f2887a2fe3d1f6f9118b8cc0`: the Garage overlay was
dismissed, all four representative Loft drive/crossing scenes succeeded and
the viewport now fills 960×540. Measured the actual images against the Garage,
Home Office, Games Room and Kitchen references. Nursery standalone preview
remained blank and the stricter check failed it (no Nursery quality claim).

The new crates, book silhouettes and stacked parcels improved variety, but
the key/ambient balance and full-floor transparent wear layer resulted in an
overly amber, dark appearance. Shadows were too diffuse/heavy. The book stack
looked like a plain box, and the blanket inside the crate looked like a solid
block. The hazard crossings still used primitive labels and opaque black
rectangles. **Reject this pass as final.** SwiftShader was visibly slower;
its timing is not mobile FPS, but avoid the unnecessary transparent floor
overdraw before physical performance testing.

## Pass 3 — material, hazard and environmental revision (under review)

- Baked the seams, restrained dust and nail impressions into one 1024px
  albedo atlas using the original oak grain; removed the full-floor blending
  pass. Kept the prior normal map with repeat UVs. Restored more neutral light
  and smaller, gentler shared contact/cast shadows.
- Reviewed the updated storage kit at driving scale in Blender: the new book
  cover actually reads as the original Home Office Woodland Birds artwork;
  an alternate cover uses the same existing atlas, rough-sawn textured crate
  slats and woven blanket instead of flat colours. The asset-level review is
  not a replacement for the actual WebGL2 comparison.
- Candidate storage materials now cover the ordinary side walls across the
  remaining sections; keep distinctive themed clusters, a clear collision
  edge and sparse larger rear props outside every solid wall. Use textured
  timber near path bends and tunnel supports; retain the existing route and
  exact collision rectangles. Slalom crates and trunk-fork obstacles get
  physical meshes sized to their original collider.
- Original low-cost shared hazards: pendant, VHS, hollow roll, rounded merged
  packing scatter and insulation texture. First Blender study rejected the
  insulation as pink boulders; regenerated an irregular continuous torn
  blanket with an original 128px fibre texture and reviewed the second study.
  The hazard templates use the original moving hazard poses; no simulation
  changes. Replaced opaque floor-hole rectangles with small indexed cutout
  meshes, exposed timber and dark subfloor; checked rectangle coverage and
  no overlaps across 100 seeds per applicable type. Ramps/boards use textured
  wood rather than solid-colour decks.
- Product art kits (GLBs): 507,328 B finishes, 279,660 B toys, 129,984 B
  hazard shapes, total 916,972 B. Compare the previous source-toy downloads
  alone of 1,828,352 B: still about half the previous transfer, with substantially
  more scene content. The number of geometry/material draws is different;
  do not infer physical device frame rates from bytes or software capture.
- The two new `scenes-up/down` suites permit all twenty section types to be
  inspected at the actual camera scale in each mirror. They are explicitly
  static artwork views, not driving or multiplayer evidence. The regular
  drive/cross suite remains. The candidate is still a draft pending actual
  visual review, repair of any remaining deficiencies, and Jawaad's final
  physical phone performance/driveability tests.

