# Garage Shed: Blender track pipeline

Garage Shed is the first Blender-built track. It shares the solo and multiplayer track lists, driving controls and thirteen car models with Home Office and Games Room.

![Overview](renders/overview.png)

For refinements, follow the [branch workflow](../../CONTRIBUTING.md#moving-garage-shed-refinements-to-main) and [pull request readiness](../../CONTRIBUTING.md#pull-request-readiness). Keep the PR in draft during author iteration. Authorised contributors may merge after finalisation and passing checks; independent review is optional.

## Look at it in your browser

```sh
npm ci
npm run dev
```

Then open **http://localhost:5173/?track=garage**. Drive with the arrow keys
or WASD. Left Shift boosts and R puts the car back on the course.

- `?quality=high` turns on 4× MSAA, sharpening, ambient occlusion (SSAO) and up to 2 pixels per CSS pixel. It is the default on desktop.
- `?quality=phone` is the same without SSAO. It is the default on touch screens. If the picture stays below about 42 frames a second it tries `low`, and keeps it until the page is reloaded only if that is faster (Low Power Mode holds any picture to 30).
- `?quality=low` draws 1.5 pixels per CSS pixel with no MSAA or sharpening.

## The course

About 53 m of course, a lap of roughly 75 to 95 seconds. The camera and the car
handling are Home Office's: the same camera angle and distance, the same steering
and grip, the same jumps, falls and recovery.

1. **Start straight** along the front of the shed.
2. **The upturned lawn mower.** The mower lies upside down along the straight, turned so its
   handle lies on the far side of the blade. Drive up the wide plank, along the blade (a narrow
   bridge across the open deck) and off the blade's bent tip. At full throttle the jump clears
   the folded handle (it lands about 0.9 m past the tip); a slower, more controlled jump lands on
   the handle. Fall into the deck and you crash. Only a jump off the blade may drop this far
   (`bladeDrop` in `garage-physics.ts`).
   **The handle is a trigger.** Land on it and the blade turns exactly once, in about a second,
   and stops back in line with the ramp, so there is always a way across
   (`stepBlade` in `garage-physics.ts`). Any car on the blade while it spins is thrown off
   sideways and crashes. Solo, you cannot be on the blade at the same moment, so there it
   only shows; it matters once cars share the course. The zone is `Trigger.MowerHandle` in
   the Markers collection, and exports as `spinner.trigger` in `garage-track.json`.
3. **Tyre-stack hairpin.** The shortcut runs straight through the upright tyre:
   turn hard left off the straight onto the narrow board and line up with the hole.
4. **The slalom.** Four rows of cones, boxes, a tyre and a crate stick out from alternate sides on the open floor by
   the oil drum and the tool chest, then the road turns by the bicycle and runs back to the scooter. The tyre shortcut
   joins it at the first bend. A test drives cars at every row and at the line between the slalom and the lane back.
5. **Up the scooter.** A rubber ramp leads onto the deck, which leans on a crate. It is narrow, with no rails.
   Near the top is the empty hole for the steering column: a wheel drops into it, which slows the car, pulls
   it to that side and kicks it into a small hop on the way out. There is room to steer past on either side.
6. **Plank up to the workbench.** Fall off any raised section and the car recovers.
7. **Paint tin slalom** on the bench, through the spilt paint. Paint only slows a car a little (the oil slicks
   in the floor slalom are the slippery ones), and tyres pick up
   the colour and print it along the bench until it wears off (`src/garage/paint-tracks.ts`).
8. **Toolbox drawer.** The bottom drawer of the red chest lies on the bench.
   Rubber wedges get you in and out, and screws, nails and a screwdriver rattle
   around inside. A sponge waits at the exit. The drawer fills the bench from its front edge
   to the chest, so there is no way round it (`DRAWER` and `CHEST` in `build_garage_blend.py`,
   and the same sizes in `model_props.py`).
9. **Round the far end of the bench.** Along the back wall, round the end and back along the front edge. A row of
   tools (`BenchDivider` and `BenchClutter`) closes the direct way to the plank; a test checks that no car fits through it.
10. **Gutter run** down to the floor: a length of old rain gutter, a drip tray to turn round on, and a second gutter. A car thrown up the curved sides slides back to the middle (surface kind `gutter`).
    It ends on the treadmill.
11. **The home gym**, in the middle of the floor. `src/garage/gym.ts` holds the timing and the force of everything that moves.
    - **Treadmill.** The belt runs against the cars at 300 units/s; a car flat out does 435. Flat out takes about four and a half
      seconds, boost about two and a half, and a slow car is carried back to the gutter. `TREADMILL` places it.
    - **Dumbbells.** Three, on alternate sides of the lane.
    - **Kettlebell**, on a rope from the ceiling, swinging across the lane every 2.4 seconds, so that it is in the way of two cars in three
      that do not look. A hard knock throws a car aside and takes most of its speed. `KETTLEBELL`.
    - **Shop vacuum**, at the hairpin. Its lamp flashes and dust creeps towards the nozzle for a second, then it pulls cars wide for
      nearly four, up against the nozzle if they are slow or on the outside, then rests for a second and a half. `VACUUM`.
    - **Weight jump.** Fast enough and a car clears the plates behind the ramp; too slow and it lands among them and loses speed. `JUMP`.
    - **Robot vacuum**, on the wide stretch after the jump. It is on the racing line about three quarters of the time, on
      a fixed round of 19.2 seconds, turning on the spot at each corner. It pushes aside any car in its way, and a hard knock
      takes most of the car's speed and can spin it round. The strip of light on its front is blue while it drives and blinks
      amber while it turns. `ROBOT` holds the round: keep it a car's length clear of anything solid, so it cannot pin a car (a test
      checks this), and keep `NoRecover.Robot` round it.

    In a room the kettlebell and both vacuums follow one clock that the server sends, so every driver sees them in the same place.
    It never stops during a race. In practice it waits while every car is parked out of the hazards' reach. The moving parts are in the `Gym` collection and export as `gym` in `garage-track.json`.
12. **Under the workbench.** A dark run beneath the bench top. The top fades out
   while you are under it, and your car dims with the light.
13. **Past the garage door**, the mop bucket and the car-cleaning shelf, and back to the line.
    A foot pedal beside the pressure washer sets off a jet of water across the lane behind you: it shoves
    any car in it sideways, six times as hard at the nozzle as at the far side, and leaves the floor slippery for a few seconds. The pedal is in the `Pedal`
    collection, its zones are `WasherZone.pedal` and `WasherZone.jet` in Markers, and all three export as
    `washer` in `garage-track.json`. `WASHER` in the build script places them; `stepWasher` in
    `src/garage/garage-physics.ts` holds the timing and the force.

Laps count only through all twelve gates: the lawn mower (on the blade itself, so the
mower cannot be driven round), past the handlebars, the slalom, the bicycle, the scooter, the paint tins, the drawer,
the far end of the bench, the shop vacuum, the jump, under the bench and the garage door.
On the floor a gate counts at any distance from the road, unless another lane is nearer. Between gates,
the car with the least road left to the next one is ahead in Lap Race positions. In Elimination, the camera follows the
car furthest along the valid route branch, independent of recorded lap gates. Grounded cars use height-aware projection;
during jumps and drops, progress follows horizontal movement near the previous route sample, so the height of the
flight does not give or remove the lead. Genuine overtakes still count. A drop is not a crash until physics confirms it.
Solo and Lap Race cameras follow the interpolated car position and height even when airborne; on confirmation of a
crash they hold until recovery. The shared Elimination camera follows the eligible leader, including jumps and drops.
Physical obstacles and drops are the primary way to control shortcuts. Both Garage Shed and the home office
share `src/garage/route-recovery.ts`: it prefers continuous route projection, keeps lap credit separate, and
rejects a large forward jump to a different branch across a route landmark (gate position or start line, not
whether a gate was collected). It returns the car to a nearby safe position after 0.2 s of confirmed re-entry,
with a message. No recovery for simply driving wide, missing a gate while driving continuously, or
taking a same-sector shortcut such as the tyre. A car that swings wide beside another lane
keeps its place in its own until it has settled on the other road for 0.2 s. The shared camera stays near the validated branch if the
leader is making a suspect transition; jumps remain tracked. Only a crash or sustained exit from the moving
Elimination boundary costs a life. Regrids use the same validated route progress and avoid gym hazard zones.
The guard is a fallback, not a substitute for physical separators: cuts within a sector may still work.
Validate layout changes, both intentional shortcuts, wide approaches, and recovery using the actual car.

**No track has a floor boundary.** On the floor of any room a driver is never told "Off the course", however wide they go: tape,
where there is some, only shows the way. Up on furniture the message still comes more than 2.2 road half widths from the middle
of the road, counting height 2.5 times. It is a hint in solo drive and moves nobody. Cutting past a checkpoint still puts a car
back, as above. `test/open-floor.test.mjs` checks every track.

**"Stuck?" with a Recover button** shows just above the car in solo drive (`src/stuck-hint.ts`). On every track: after 5 s (here) or
6.5 s off the road without getting any further round the lap; not in the air or on the built-in shortcut. Here only: also after 2 s on the
pedals going nowhere. On the other tracks `src/office/unstick.ts` puts a jammed or shut-in car back by itself.

**In a Garage race it does here too**, since nobody has a Recover button there (`server/garage-race.ts`): after 2.6 s of trying without
moving, or 6 s shut in off the road. The garden hose past the mower is where it is needed most: a car that lands short goes through the side
of it and lies inside. For a person only gas and boost count as trying, and 0.75 s off the pedals begins the count again, so nobody is moved
who stands, brakes or backs up. No car is moved on the treadmill or in the shop vacuum's pull. The campaign's Garage race does the same
for the player's car, beside its Recover button (`src/campaign/boarded-rooms.ts`).

**The floor has no rails and no tape.** What keeps a driver on the road is solid: ladders, tyres, crates, cones, bundles
of timber, a cupboard under the bench. They are listed in `CLUTTER` in `build_garage_blend.py`. Arrows of masking tape stand
where the way on is not plain to see (`FLOOR_ARROWS`), and only guide. All the floor a car can reach is on the track. The bench
keeps its masking tape along both edges, where the drop is the limit.

So a gap between two objects is a way through. After moving anything, run `node art/garage/check-shortcuts.mjs`: it measures
how much a car could save by cutting across the open floor. It fails if any cut saves more than 0.35 m, or more than 2.6 m past
a gate, which would put a driver ahead in Elimination (the tyre shortcut is allowed).

**Lamps on the floor.** The room's own lights leave the front of the shed dim, so two work lights stand off the
road there, aimed at the start and the tyre hairpin. A torch lights the turn under the workbench. They are listed in `FLOOR_LAMPS` in
`build_garage_blend.py`: where each stands, the point on the floor it lights, its power and the width of its beam. They
are solid. Changing one needs a full bake.

After changing a prop or the layout, look for flickering faces and for places where the car drives
through what you see (about half a minute, changes nothing):

```
blender -b art/garage/garage-shed.blend -P art/garage/check_geometry.py
```

## Refining the props

New to Blender? Start with **[BLENDER-BEGINNERS.md](BLENDER-BEGINNERS.md)**, a step-by-step
walkthrough from opening the file to seeing your change in the game.

Every prop lives in **`art/garage/props.blend`**, one collection each: `Prop.Mower`,
`Prop.Bike`, `Prop.PaintTins` and so on (26 in all, also in Blender's Asset Browser).
`garage-shed.blend` links them in at their places in the shed, so:

1. Open `art/garage/props.blend` in Blender. The props stand in a row along X.
2. Reshape them, add detail, add modifiers (Bevel, Subdivision, Solidify… they are
   applied on export), change or add materials, delete parts or add new objects to a
   prop's collection.
3. Save, then export (below). There is no need to touch `garage-shed.blend` or re-run
   the build script: the exporter reads the props through the link.

Rules of thumb:

- **Keep each prop where it is** in props.blend. Its collection's *Instance Offset*
  (Collection properties) marks the spot that lands on the prop's place in the shed.
  If you do move a whole prop, move the instance offset with it.
- **Drive-on props** (`Drawer`, `Scooter`, `ScooterCrate`, `Mower`, `ShortcutTyre`,
  custom property `drive_on`) are part of the course. The car drives on invisible faces
  in garage-shed.blend, so keep their driving faces at the same height and size. Dress
  everything else around them freely.
- **Textures** are box-projected in world space on export with the material's `tile`
  size, so new objects get textures straight away. To use your own UV unwrap, give the
  object a `custom_uv` custom property.
- Faces pointing straight down are dropped on export (the camera never sees them), and
  everything is joined and baked into one lightmap, so the exact polygon count matters
  less than file size: keep `garage-shed.glb` under 15 MB. Then follow [After an export](#after-an-export).
  The exporter leaves out faces that the camera can never see (`seen_from`).
- To see props.blend changes in an open garage-shed.blend, right-click `props.blend` in the Outliner's *Blender File* view and choose *Reload*, or reopen the file. Then check
  them in place.

### After an export

```sh
node scripts/compress-models.mjs
blender -b -P art/garage/phone_pictures.py
```

The first packs the files. It also cuts the shed into 2 m sections, so that the game skips what is off the screen, and moves the pictures to
`garage-pictures.glb`, which the shed and the props both use (`scripts/garage-models.mjs`). The second makes `garage-pictures-phone.glb`, the same pictures smaller
wherever a phone cannot show their full detail. `phoneDetail` in `garage-models.mjs` sets how much they keep. `npm test` says if either step was missed.
Phones load the smaller pictures, and tablets and computers the full ones. To see them on a computer, use the browser's phone view.

**The lawn mower** is a full model of a petrol rotary mower, lying upside down: pressed
steel deck with caked grass inside, the blade on its spindle across the rim, engine with
shroud, fuel tank, air filter and muffler underneath, tread tyres with height levers, the
handle folded down with its bail and cables, and the grass catcher off on the floor. It
is made by `model_mower.py`:

```sh
blender -b art/garage/props.blend -P art/garage/model_mower.py
```

That replaces everything in `Prop.Mower`, so run it only to start the mower over. `refine_mower.py` smooths just its deck, lip and tyres, and
`mower_grass.py` lays the clippings; both leave the rest alone.
The blade and its fittings are their own collection, `Prop.MowerBlade`, so the game can spin them
(the build appends them into a `Spinner` collection as one mesh, `Mower.blade.spin`, which is exported in
`garage-loose.glb`, not baked into the shed). `Mower.root` is its place in the shed. The mower itself hangs off `Mower.body` (turned
over), and the blade, catcher and clippings hang off `Mower.root`. The blade's top face
is where the cars drive, so keep it where it is.

Re-running `build_garage_blend.py` never overwrites a prop that is already in
props.blend; it only adds props that are missing. Delete a prop's collection from
props.blend to get its blockout back on the next build.

## Surfaces: how things look

Every material is dressed from one table, `SURFACES` in **`art/garage/surfaces.py`**: which picture
it uses, how large it repeats (`tile`, metres), its `tint`, its `shine` and how it lies (`uv`).
The pictures are painted by **`art/garage/make_surface_textures.py`** into `textures/`:

- `<name>.png`: colour, with grime, scratches and chips painted in
- `<name>-orm.png`: green is roughness, blue is metal, so worn spots shine differently
- `<name>-nrm.png`: surface relief. The game adds it; the baked lightmap ignores it. Smooth metal and liquids have none: packed small,
  a nearly flat relief or a faint change of shine comes out in blocks, and a mirror shows every one

| `uv` | How the picture lies |
| --- | --- |
| (none) | Box projection in world space |
| `vary` | The same, but each part shows its own bit of the picture |
| `grain` | Runs along each part's longest side. `boards` says how many boards the picture holds, so a single plank shows a single board |
| `wheel` | Wrapped round a tyre: tread from the lower half of the picture, sidewall from the upper |

Round things (tins, cones, pots, pipes) carry an `axle` property: the picture is wrapped round it, with the join on the side the camera never sees.

Four small scripts make the shapes and prints that the props share:

- **`labels.py`** paints `textures/labels.png`, one sheet with every printed label, sticker and badge (all invented brands). Add one to `LABELS`,
  then put it on something with `label_mesh`. Run it with `blender -b --factory-startup -P art/garage/labels.py`, before `make_surface_textures.py -- tyre`, which takes the tyres' lettering from it.
- **`tyres.py`** makes car tyres: a bulging sidewall and tread blocks cut through to the shoulder.
- **`cartons.py`** makes cardboard boxes: flaps that meet, creased edges and brown tape.
- **`spun.py`** makes round things with just enough sides to look round from the game's camera, and a rolled-out copy of their surface (the `Unrolled` UV layer) so that the baked light has no seam. The exporter uses that layer and then drops it.

Because pictures repeat, avoid one-off marks in them: a single bold stain or chip shows up again a metre away.
Marks that should be seen once go on as geometry (`puddle`) or in the floor's own map, below.

To change a surface, edit its line in `SURFACES` or its painter, then:

```
blender -b --factory-startup -P art/garage/make_surface_textures.py -- bench ply   # only if you repaint; names optional
blender -b art/garage/props.blend -P art/garage/surfaces.py -- --save              # dresses the props (close props.blend first)
blender -b -P art/garage/build_garage_blend.py                                     # the shed
blender -b art/garage/garage-shed.blend -P art/garage/export_garage.py             # bake and export
```

`surfaces.py` rebuilds the nodes of the materials it lists, so change those in the table, not in
Blender. It leaves the grass alone. It also gives hard-edged props a small
**Bevel** modifier the first time; adjust or remove those in Blender as you like.

### The concrete floor

The floor fills most of the screen, so it has its own look, in **`src/garage/floor-look.ts`**, made of four layers:

- a 2.1 m picture of plain concrete (`concrete.png`, `-nrm`, `-orm`)
- `floor-wear.png`, one picture over the whole floor: red is oil soaked in, green is dust, blue is tyre and foot dirt
- `floor-cracks.png`, the same way: red is the distance to the nearest crack, green how open it is, so cracks stay sharp close up
- fine grain and the saw-cut joints every 2.1 m, which the shader draws, sharp at any distance

`blender -b --factory-startup -P art/garage/make_floor.py -- tile wear` paints the pictures (`tile` or `wear` alone does half).
Then build and export as above.

`litter()` in `build_garage_blend.py` scatters leaves, shavings, grit, washers and offcuts. Cars cannot feel them, and they
keep off the racing line.

### The light

One soft low sun (`Key`) reaches the whole shed through the back wall, as if that were glass, so everything has one clear shadow that falls the
same way as the cars' own. The window sun, the sky, the lamps on the floor and the dimmed tubes add to it. `Blind.*` in the `BakeOnly`
collection stands behind the wall and stops everything but the key. The bake (`bake_lightmap` in `export_garage.py`) also lets light through
what hangs on the back wall, and through tape and stickers, which are too thin to shade what they are stuck to. Tape on the floor takes the
light of the floor under it, point by point. The blinds have a material of their own: give one the wall's and the window sun comes straight through.

## Remodelling props

**`art/garage/model_props.py`** models most props from real parts: the bike, buckets, paint tins, tool
chests, the drawer on the bench, cable reel, pressure washer, vice, tools on the pegboard and so on. Each has its own `model_...`
function, in metres from the prop's anchor. After changing one, run it for that prop only:

```
blender -b art/garage/props.blend -P art/garage/model_props.py -- --save Bike Vice     # close props.blend first
```

It **replaces the parts** of the props you name (or of all of them if you name none), so don't run it on
a prop you have since reshaped by hand. It never touches the mower or the garage door. Keep each prop near its present outline: the cars hit invisible boxes in garage-shed.blend.
The ladders and slatted floor crates are made in `build_garage_blend.py` (`place_clutter`).

`RampBags` and `RampCrate` block both sides of the mower ramp: the bags and pots reach from the front wall to the
ramp, the crate from the ladder to the ramp. Keep the gaps under 3.5 cm (the car is 3.7 cm wide) if you reshape them;
a test in `test/garage.test.mjs` drives cars at both sides.

The lanes to and from the workbench are kept apart by one row: timber, `JerryCan`, flattened boxes, `CableReel`,
`Bucket` and more timber that ends under the bench. Another test checks that no car fits between them.

Parts thinner than about 13 mm (spokes, wires, bristles) are smaller than a pixel of the lightmap, so the
export gives each its own strip of it (`wrap_thin_parts`). Rims and lips of bigger parts are widened there too
(`widen_thin_islands`). If an edge looks black in game but not in Blender, start with `LEAST_ISLAND`.

## The Garage Shed cars

All the Blender-built tracks share these thirteen cars. The browser remembers the driver’s selection. Each model includes a floor, wheel wells and running gear for crash flips. See the underside method in `car/sculpt.py`.

| Car | Blender file | Script | Files in `src/assets/garage/` |
| --- | --- | --- | --- |
| Whiteout: white coupe (the default) | `car/coupe.blend` | `car/build_coupe.py` | `garage-car.glb`, `-picture.webp`, `-shadow.png` |
| Voltage: blue hypercar | `car/hyper.blend` | `car/build_hyper.py` | `garage-car-hyper.glb`, `-picture.webp`, `-shadow.png` |
| Thunder Seven: endurance classic, pale blue and orange | `car/endurance.blend` | `car/build_endurance.py` | `garage-car-endurance.glb`, `-picture.webp`, `-shadow.png` |
| Razorback: striped wedge | `car/wedge.blend` | `car/build_wedge.py` | `garage-car-wedge.glb`, `-picture.webp`, `-shadow.png` |
| Shadowstrike: satin supercar | `car/stealth.blend` | `car/build_stealth.py` | `garage-car-stealth.glb`, `-picture.webp`, `-shadow.png` |
| Redline: red classic, number 9 | `car/classic.blend` | `car/build_classic.py` | `garage-car-classic.glb`, `-picture.webp`, `-shadow.png` |
| Riptide: open-top, turquoise | `car/speedster.blend` | `car/build_speedster.py` | `garage-car-speedster.glb`, `-picture.webp`, `-shadow.png` |
| Quicksilver: silver fin | `car/fin.blend` | `car/build_fin.py` | `garage-car-fin.glb`, `-picture.webp`, `-shadow.png` |
| Backfire: white and orange box-arch rally car | `car/rally.blend` | `car/build_rally.py` | `garage-car-rally.glb`, `-picture.webp`, `-shadow.png` |
| Nightshade: purple muscle car | `car/muscle.blend` | `car/build_muscle.py` | `garage-car-muscle.glb`, `-picture.webp`, `-shadow.png` |
| Dust Devil: yellow desert pickup | `car/truck.blend` | `car/build_truck.py` | `garage-car-truck.glb`, `-picture.webp`, `-shadow.png` |
| High Roller: green race coupe with 67 on the roof | `car/dome.blend` | `car/build_dome.py` | `garage-car-dome.glb`, `-picture.webp`, `-shadow.png` |
| Yellowjacket: black wide-body with yellow stripes | `car/widebody.blend` | `car/build_widebody.py` | `garage-car-widebody.glb`, `-picture.webp`, `-shadow.png` |

- `src/garage/cars.ts` lists the cars in the menu, with their names and colours. To add one, copy a
  build script, run it, bake its shadow and add it to the end of that list. Raise `carCount` in `src/car-bounds.ts` to match:
  rooms and profiles refuse a car beyond it. Give it a place in `order` in `cars.ts` too, which is the order drivers see. `car/sculpt.py` is the modelling
  kit the scripts share, and its top comment lists the commands.
- The build scripts keep your hand edits: they only make a `.blend` if it is missing
  (`-- --force` rebuilds). After editing one, export with
  `blender -b art/garage/car/coupe.blend -P art/garage/car/build_coupe.py -- --export`.
- Each car's ground shadow is baked from its model: `blender -b art/garage/car/coupe.blend -P
  art/garage/car/make_shadow.py`, the sun's shadow for 36 headings. Re-run it after changing a
  car's shape. `SUN_STRENGTH` against `SKY_STRENGTH` sets how deep it is: keep it as deep as the shadows baked into the room.
  The car also casts real-time shadows on itself. Add new cars to `NAMES` in that script.
- The garage's showroom has its own picture of each car, in `src/assets/showroom/`:
  `blender -b -P art/garage/car/make_showroom.py -- dome` makes one, and no name makes them all, with the table
  they stand on. Add new cars to `NAMES` there too. `kind` in `cars.ts` is the line above the car's name.
  The pictures swap in detailed wheels from `car/show_wheels.py`, where `STYLES` sets each car's design; the track
  models have a light version of the same.
  Every car has a `car/show_<name>.py`, which describes their lamps, grille, vents, panel gaps and cabin once.
  `car/show_parts.py` makes those in full for the picture (`Show`) and in a light version for the track (`Game`), so the two
  match. After changing one, run the car's build script with `-- --force`, bake its shadow and make its picture again. Hand
  edits in that car's `.blend` do not reach the picture.
- A car is exported as one mesh with a piece for each material, because the game draws every piece on its own. The `.blend`
  keeps the parts separate.
- Every car has the same 38 x 20 unit footprint as the other tracks' car, so driving and
  collisions match. The material named **Paint** takes its colour from `cars.ts`
  (`satin: true` gives it a dull lacquer); stripes, trim and everything else keep their Blender look.
  In game, `src/garage/car-colour.ts` keeps the cars' colours true, because the shed's tone mapping
  would turn red to salmon and orange to peach.
- Cars reflect `garage-car-env.webp`: the shed at full brightness, plus two tube lights that light
  nothing, which draw the thin bright lines over glass and paint. To change them,
  edit the tubes in `render_env` and run `blender -b art/garage/garage-shed.blend -P
  art/garage/export_garage.py -- --car-env` (half a minute). `carAmbient` and `carReflect` in
  `garage-render.ts` set how strongly it lights the paint and shows in it.
- Cars also brighten, dim and warm with the light baked on the course where they are driving.
- The earlier car is still here as `racer.blend` and `build_racer.py`. The new ones use that script's
  mesh helpers. Running it exports the old car over the coupe.

## How it fits together

```
props.blend ──linked into──►
garage-shed.blend ──export_garage.py──►  src/assets/garage/
   Visual        ─► garage-shed.glb        one joined mesh: materials, UVMap (detail) + Lightmap UVs
   (its pictures) ─► garage-pictures.glb, garage-pictures-phone.glb   made after the export, as above
   (Cycles bake) ─► garage-lightmap.webp   sun, bounce light and AO, on a log scale
   (same bake)   ─► garage-ground.webp     how bright the ground is under a car, on the floor and on the bench
   (panorama)    ─► garage-car-env.webp    360° render of the shed for reflections, with tube lights
   (make_floor)  ─► garage-floor-wear.webp, garage-floor-cracks.webp
   Loose         ─► garage-loose.glb       movable props, one node each, lit in real time
   Route/Surfaces/Collision/Loose/Markers ─► garage-track.json   gameplay data in game units
                 ─► art/garage/renders/reference.png, overview.png   Cycles stills to compare against
```

In game (`src/garage/`):

- **Static scene** (`garage-render.ts`): GLB materials with the baked lightmap on UV1.
  This is where the soft shadows, bounce light and contact darkening come from, at almost
  no cost on phones. `room-light.ts` reads the light, lets each surface's relief catch it from the window's side, and
  works out where the window and tubes show in glossy things. Static meshes are masked out of real-time lights so nothing is lit twice.
  Materials ending in ` (overhead)` fade while the car is in an `Overhead.*` zone.
- **Cars and loose props**: one real-time light aimed like the Blender sun, plus image-based
  lighting from `garage-car-env.webp`, both dimmed inside `Shade.*` zones. The real-time light also follows
  the ground: `ground-light.ts` looks up how much of the baked sun reaches the spot, so a car goes dark as it drives into the shade of a
  tyre, its own shadow fades there, and its tyre tracks take the colour of the light they lie in. Their shadows cannot be in the bake,
  so `contact-shadow.ts` gives each one a dark line where it stands and its outline swept along the floor away from the sun.
- **Camera**: Home Office's (`track-camera.ts`, `isometric.ts`), following the car's height.
- **Post-processing** (PlayCanvas `CameraFrame`): AgX tone mapping (the same as the
  Blender renders), then contrast and richness (`car-colour.ts`), light bloom, vignette and a little vibrance. Add MSAA except on low quality, and SSAO on high.
- **Gameplay** (`garage-physics.ts`): the shared `stepCar` handling, Home Office's jump, fall and
  crash rules on top of the Blender surfaces, box and outline colliders, pushable props, gates and lap timing.

## Scene contract

`export_garage.py` relies on these collections and names in the .blend:

| Collection | What goes in it | Exported as |
| --- | --- | --- |
| `Visual` | Everything you see in game, including the props linked from props.blend (collection instances) | GLB + baked lighting |
| `Overhead` (inside `Visual`) | Things the car drives underneath | GLB, with ` (overhead)` materials the game can fade |
| `BakeOnly` | Ceiling, the two near walls, the strip lights and the sky behind the window. They bounce or emit light in the bake but would block the camera | Nothing (lighting only) |
| `Lights` | Blender lights for the bake. `Sun` also aims the cars' real-time light | Baked into the lightmap, `toSun` |
| `Route` | `TrackCentre`: closed 3D poly curve along the middle of the course, custom property `half_width` (metres) | `points`, `halfWidth`, and `light` (the baked light along it, for the paint prints) |
| `Surfaces` | Faces the cars drive on, any slope. Custom properties `kind`, `grip` (1 is normal, below 1 slides), `no_recover` (never put a recovering car here) and optionally `paint` (wet paint's linear colour, printed by tyres) | `surfaces` |
| `Collision` | Invisible boxes (rotate around Z only) and upright solids with a convex `outline`. `solid_scenery` in the build script cuts the outlines from the models themselves, one at the height of a car's body and more above it where the shape changes, so tyres, tins and cones are hit where they look solid. Name a new prop's solid parts in `SCENERY` there, and curves with `wall_width`/`wall_height` for rails | `colliders` |
| `Gym` | The belt, kettlebell, vacuum lamp and robot vacuum: the parts the game moves | `garage-loose.glb`, `gym` |
| `Loose` | Movable props, each modelled around its base centre | `garage-loose.glb`, `loose` |
| `Markers` | `Start` empty (custom property `heading`, radians), `Gate.1`… empties in lap order (`label`, `half_width`), and `Shade.*` (`level`), `Overhead.*` and `NoRecover.*` boxes | `start`, `gates`, `shade`, `overhead`, `noRecover` |

Units are metres, Z up, floor at Z = 0. The car is a toy about 7 cm long, so the
shed is at real scale. The game camera looks from the +X / −Y corner. Keep tall
things on the −X and +Y sides or in `BakeOnly`, and avoid tall things on the −Y
side of the course.

The car stands on the highest surface no more than about 1 cm above it, so a
surface can pass over another (the bench over the floor). It climbs lips under
1 cm, takes off where a slope ends, and crashes after a drop of more than 40 cm,
or on landing well below the course. Keep colliders under the top end of a ramp
low, or cars on the ramp snag on them.

UVs: props get world-space box-projected `UVMap` coordinates on export, so you
can move and scale things freely. Set a `tile` custom property (metres) on a
material to change how large its texture repeats. Objects with a `custom_uv`
property (the track ribbons) keep their own UVs.

## Working on the look

1. Open `art/garage/garage-shed.blend` in Blender 4.2 or newer.
2. Change lights, materials, props or the route. Render with Cycles to judge the result.
3. Export:
   ```sh
   blender -b art/garage/garage-shed.blend -P art/garage/export_garage.py              # full bake
   blender -b art/garage/garage-shed.blend -P art/garage/export_garage.py -- --quick   # smaller lightmap, fewer samples
   blender -b art/garage/garage-shed.blend -P art/garage/export_garage.py -- --draft --no-stills   # full-size lightmap, a quarter of the samples
   blender -b art/garage/garage-shed.blend -P art/garage/export_garage.py -- --no-stills   # full bake, keeps the last panorama and stills
   blender -b art/garage/garage-shed.blend -P art/garage/export_garage.py -- --keep-light  # only textures changed: no bake
   blender -b art/garage/garage-shed.blend -P art/garage/export_garage.py -- --data    # gameplay data only, no bake
   ```
   or run `export_garage.py` from Blender's Scripting tab.
4. Refresh the browser. Vite reloads the new assets.
5. Run `npm test`. `test/garage.test.mjs` drives two laps with an autopilot and checks the
   jump, the shortcut, the dark run and falling off the bench.

`build_garage_blend.py` generates garage-shed.blend, its tileable textures and the
whole course: room, route, driving surfaces, colliders, lights and markers. Re-running
it **overwrites** garage-shed.blend (but not props.blend), so make layout changes in the
script, and prop changes in props.blend.

## Ideas for the next pass

- **Split lightmaps**: give the floor and bench their own lightmap so the sun edges and contact shadows get sharper.
- **Shadows across cars**: a car dims as a whole with the ground under its middle; a shadow's edge does not run across it.
