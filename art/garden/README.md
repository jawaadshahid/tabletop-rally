# Garden

One of the game's tracks, ID `garden`: solo, Lap Race and Elimination. Open `/?track=garden` or pick it from Choose track. Not to be
mixed up with the Garage Shed (`garage`).

For work on it, run `npm run dev` and open `/garden.html`, which is not part of the build. `?at=0.5` starts half way round the lap,
`?clock=2` starts the hazards at that second and `?hold` keeps everything still. `?look=3.3,2.4` points the
camera at a spot on the plan, in metres (a third number is how high), and `?zoom=2` goes nearer. `?race=laps` and `?race=elimination` race three computer
drivers, on the server's own race.

In rooms `server/garden-race.ts` runs the hazards and `src/garden/garden-motion.ts` packs where they are; `garden-room-render.ts` only
draws that. The recordings follow the game's sound settings; engines, slides and knocks are the game's own (`src/garage/impacts.ts` says
what each solid here is made of).

- `build-garden.mjs` holds the whole layout, in metres, with the lawn at height 0. It writes `src/assets/garden/garden-track.json`, which the game loads, and `garden-layout.json`, only for the art scripts. Run
  `node art/garden/build-garden.mjs` after every change. It prints the lap length, hard edges with a gap in them, drops that are not
  drops, jumps, and solids near the middle of the road. The one open edge it reports, at (2.65, 3.45), is the way on to the shortcut.
- The lawn has holes where the road goes underground and where the pond is. The turf over the ants' nest is only drawn, and fades while
  a car is below it. Whatever is of the kind `pit` (the pond, the bushes inside the climb) puts a car back on the road.
- The edges are of three sorts: solid things (`H`, `W`), a painted line (`L`), and drops (`D`). A line is Garden's answer to the tape in
  Home Office: pitch paint on grass and gravel, chalk on the patio. It only marks; some 7 cm of ground lie behind it before anything solid.
- On the ground the road is closed on both sides. `test/garden.test.mjs` looks for a way out. Stones fill the slits a car could push through, and
  `src/garden/unstick.ts` puts back whoever still ends up on a lawn with no way out, such as off the climb. Low ramps have an edge up to about 17 cm:
  a car that falls less than that is not taken to have crashed, and would be left outside the road.
- The shortcut is on to the seesaw as the pigeon lands, through the air and along a bough. A mistimed car tips the seesaw over and comes
  down in the `pocket`, which leads back to the road. The pigeon only tips the seesaw when somebody is on its near half: its
  foot never stands in the air in front of a car that comes late. The `landing` (boards and a rail) fills the corner between the road and that foot. Cars land on the bough's first, nearly level piece; one that is still rising would fly through a steeper one.
  Its second piece widens into the `join`, a fan of boards that ends level with the rope bridge all along its mouth. The bridge climbs there,
  so anything with a level end leaves a lip: a car goes in under the bridge and falls.
  Keep checkpoints off the stretch of road it leaves out.
- The camera looks almost straight down: tall things belong at the back and on the left, and no sky is ever in the picture.
- Driving, crashes and recovery are the Garage Shed's (`src/garage/garage-physics.ts`, `route-recovery.ts`), unchanged; the camera and the
  help for stuck cars are Home Office's.

## Artwork

- `build_garden_art.py` makes what it looks like, the way the Games Room's script does: from the layout file, with the office's `making.py`, light
  and export. Run it after every change to the layout or a model; a test fails until you do. It takes some minutes; `-- --quick` is a
  draft and `-- --count` only builds and counts triangles. Commands are at the top of the file.
- `garden_models.py` has the models, `garden_plan.py` where the road runs and how to get from the plan to Blender. `build_garden_things.py`
  makes what moves (`garden-things.glb`), which the game lights live; run it after changing one of those.
- Everything still is cut into squares of 2.2 m, plants into .7 m, so that the game draws only what is in the picture. The turf over the
  nest is a group of its own (`nest`), since it fades.
- `plants.py` grows the flowers. Each corner of a petal or leaf carries its own light, baked, so in the game plants need no lighting. `clear()`
  leaves out any bloom or leaf that would hide the road from the camera.
- `make_textures.py` makes the grass, soil, path, gravel, hedge, bark, rock, brick and the pond's bed: thousands of modelled blades and crumbs, looked at from above.
- `garden-grass.json` says where tufts stand and how much sun each gets, and in `fringe` the short blades that lean over every cut edge of
  a lawn; `src/garden/garden-look.ts` grows the blades from that.
- The pond is one flat sheet. How bright its corners are says how deep it is there; `src/garden/garden-pond.ts` draws the rest: the bed
  under it, ripples, koi, the light on the shallows and what the surface mirrors. None of that touches the driving.
- What grows sways a little. How far is the fourth number of a corner's colour, by its height over its own ground (`standing()`).
- The lawn that stays round the nest when its turf fades takes its light from that turf (`under_turf()`).
- The sun's strength and colour stand both in `build_garden_art.py` and in `garden-look.ts`, and must match.
- Very small things (pebbles, the rings of a sawn log) are marked `lies` and take the light of what they lie on. With too many separate
  pieces the light picture has no room left, and everything bakes black. Wide strips such as the road must not be: they would take their
  light from several pieces of lawn, and show squares where those meet.
- `make_sounds.py` cuts `garden-sounds.m4a` out of 18 Creative Commons 0 recordings from freesound.org; its header says how to run it, and `art/asset-register.csv` names each recording and its maker. `src/garden/garden-sound.ts` decides when each is heard and how loud.

## On a phone

Who gets the phone's files goes by the Garage Shed's rule, as in the [Living Room](../living/README.md#on-a-phone): a touch screen less than 600 points across its
shorter side. `?quality=high` gives the full ones there, to compare. After every art script run:

```sh
node scripts/compress-models.mjs
python3 art/phone_pictures.py garden
```

- The first packs the models, for every screen: triangles that meet are put next to each other in the file, which changes nothing that is seen and takes a tenth to a half off. It also moves the
  pictures to `garden-pictures.glb`, and makes `garden-plants-phone.glb`: flowers and leaves in a quarter fewer triangles, none of them more than about 1 mm out, which is one dot of a phone. `slight` in
  `scripts/garage-models.mjs` is that millimetre.
- The second makes `garden-pictures-phone.glb`, where each picture keeps about 800 dots to a metre (`closeWidths` and `gardenOnPhones` in the same file), and `garden-shade-phone.webp`, the sun's
  baked shadows at 2048 dots across instead of 4096. The soft light is the same on every screen.
- The sun's two live shadow maps are 1024 dots across instead of 2048, and pictures are sampled 4 ways along the slant instead of 8.
- The campaign's opening is this same garden, so it has the same files. The run down the stripes (`src/campaign/garden-pictures.ts`) takes only `garden-pictures.glb`, and at full size on a phone too, since
  its camera is near the ground.
- `npm test` says if either step was missed.

## Hazards and grounds

`build-garden.mjs` says where they are, `src/garden/hazards.ts` what they do, `src/garden/garden-things.ts` how they look and `garden-water.ts` how the sprinkler's water does. All but the bees,
seesaw and trampoline run off one clock of 24 s. What cars change is a few plain numbers in the same `clock`, for a room's server to own.

| | Every | Warning | What it does | Way past |
| --- | --- | --- | --- | --- |
| Sprinkler | 8 s | the jet comes round | shoves outwards, leaves the ground slippery for 2.4 s | drive behind the jet |
| Football | 8 s | the jet strikes it | knocks a car aside; can be nudged into the little goal | either side of it |
| Mole | 4 s, at any of 48 spots along the lawn, picked at random but never near the last | its soil bulges and shakes, 1.4 s | hops a car up, then its hill is in the way for 1.7 s; its hole is flat enough to drive over, and fills in again within 4 s | the other half of the road |
| Ants | 4 s, two lines | they wave their leaf, 1 s | slow a car while it is among them, and scatter | between two bands |
| Frog | 6 s | throat puffs, a ring shows where it lands, 1.3 s | cars bounce off | the other half of the boards |
| Pigeon and seesaw | 4 s | its shadow runs up the plank, 1.6 s | throws whoever is on the near end to the bough | stay on the road |
| Trampoline | always | | bounces every car on to the picnic table | |
| Bees | when a car comes by | hive shakes, 1.3 s | chase to the end of the beds; slow a car for up to 1.2 s, once | stay fast, or go under the netting |

Mown grass, the nest's floor, gravel and wet ground slide more and more. Long grass at the road's edges and the flower bed's soil slow a
car down.
