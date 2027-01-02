# Beach

One of the game's tracks, in solo play and in rooms: pick it with **Choose track** or open `/?track=beach`. Its ID is `beach`.
In rooms the server runs the hazards (`server/beach-race.ts`) and every phone draws what it says.

To work on it, run `npm run dev` and open `/beach.html`. `?at=0.5` starts half way round the lap, `&clock=4` sets the hazards' clock to
4 seconds of its 24, `&hold` keeps everything still there, `&look=5.6,5.2` keeps the camera on one spot (metres on the plan) and
`&zoom=2` goes nearer. `&peck=2` and `&squirt=3` choose where the gull and the clam are. The page is not part of the production build.

## The lap

Along duckboards at the foot of the dune, over a striped towel, up a scaffold board onto two fish boxes, down the top of a timber groyne
as it falls to the sea, across wet sand into a sandcastle by its drawbridge, round the keep and out over a slate, along the water's edge,
up a slab onto the rocks between two pools, down to the wrack line, and back through the dry sand past a beach ball.

Cars may go round the keep either way: the sandcastle's checkpoint is at its way out.

A line drawn in the sand marks the road, with an arrow every so often. Where the road turns off the groyne at the water's edge there is a
chalked arrow on the last boards and a deeper one in the sand below. It may be crossed: the soft sand beyond only slows a car. The moat, the hole, the pools and the
sea beyond low water are not to be driven into.

## What the beach does

All of it is in `src/beach/hazards.ts`, runs off one 24 second clock, and gives a warning first.

- **Books: thin ones are loose, thick ones are track.** `Book.0` and on in `build-beach.mjs` lie on the road for a car to shove aside. They are lower than a
  car's roof, 2.7 cm at most (`thinBook` in `src/garage/loose-books.ts`), and a car that shoves one keeps most of its speed. A book that is part of the track or marks its edge stands
  at least 3.9 cm high and does not move (`thickBook`). `test/loose-books.test.mjs` checks both. The game draws the loose ones, covers and all (`src/garage/loose-books-view.ts`,
  `libraries` has each room's titles), so adding or moving one needs no light baked: run `node art/beach/build-beach.mjs`.
- **The sea.** A wave every 8 seconds, each of three reaching a different distance. It carries a car up the beach as it runs and drags it
  back as it drains. The sand it leaves is slippery until it dries.
  It leaves alone a car that stands higher than the water, such as on the slab up to the rocks.
- **Spray** over the foot of the groyne as each wave strikes it, which shoves cars across the boards.
- **Razor clams.** Fourteen keyholes in the wet sand; every 4 seconds one opens and squirts, and tosses a car that is over it. It picks
  the hole a passing car is heading for, if there is one.
- **The jellyfish** (`src/beach/beach-jelly.ts` draws it) washes in on every wave and lies on the seaward half of the road. Its tentacles rise, and just under
  2 seconds into the wave they grab everyone within reach, as many as four cars at once, and pull them out to sea as it drains, where they are
  lost and put back. It crawls along the beach after whoever it has not caught yet. About a third of a second of boost tears a car free, though not
  with an empty meter; so does using oil, jets or a horn in a room (`fends` in `src/power-ups.ts`), and anything that throws it into the air. There are
  3 to 4 seconds to do it in if it grabs at once. It goes for where most cars driving along the water will be. The very top of the road is out of its reach.
  Computer drivers boost out of it after most of a second. On `/beach.html`, `?at=.6&clock=1.8&jelly=3` starts in its grip.
- **The herring gull** pecks at the towel every 3 seconds. It goes for where a car will be if it carries on as it is; a dark shadow closes
  in on that spot first. Its beak throws a car up and round, so brake, speed up or change sides.
- **The shore crab** walks sideways from one rock pool to the other over the road and back, 4 seconds each way, with a short rest
  at each end. It is always there. It nips a car round: pass either side.
- **The wind** gets up every 12 seconds, pushes cars across the dry sand.
- **The beach ball** bounces to and fro over the road all the time, there and back in 4 seconds, higher in the wind. It shoves cars
  aside, and they can knock it away.
- **Bladderwrack** on the rocks and the wrack line is slippery; soft sand drags.
- **Boards.** The duckboards' slats clack one by one under the driver's own car, and each gives a little to one side, always the same one.
  The groyne's boards sound deeper and do not move. Where they lie is `boards` in the layout.
- **Falling off something high.** A car that comes off the side of the duckboards, the plank ramp, the fish boxes, the groyne, the sandcastle's bridges or
  the rocks is back on the road half a second after it lands (`src/beach/rescue.ts`, for solo, rooms and computer drivers alike): at the last place where
  Recover would put it, never further on, standing and facing along the road. From a slope that is the top or the foot of it. It is kept out of the
  way of the crab, the spray and the weed. Down where the road lies on the sand, on the side of a bank it can climb, or
  beside something it was never on, a car is left to drive. A fall from higher than 90 units wrecks it, as on every track, and it is put back after that.
- **Seaweed and grass** lie down under cars, part, and spring back in about a second (`beach-press.ts`). That is only to look at.

The bank before the drawbridge can be driven up from its sides as well as its foot.

## What makes it

| File | What it makes |
| --- | --- |
| `build-beach.mjs` | The layout: `node art/beach/build-beach.mjs` writes `src/assets/beach/beach-track.json` |
| `make_textures.py` | Sand, rock, barnacles, canvas, and the relief of trodden and rippled sand. Python with numpy and Pillow |
| `build_beach_art.py` | Everything that stands still, with its light. `-- --quick` is a draft (6 minutes), `-- --raw` keeps the baked light and `-- --from-raw` uses it again, `-- --count` only builds it, `-- --zones` only writes where sand is damp, ridged or trodden |
| `beach_models.py`, `beach_props.py`, `beach_plants.py` | The ground, timber, rocks and sandcastle; what a family brought; marram and seaweed |
| `build_beach_things.py` | What moves: ball, crab, gull, flag |

Run the Blender ones headless as at the top of each file, or with `python3 art/bedroom/run.py <script>` where `bpy` is installed from pip.
After a layout change run the art again (`test/beach.test.mjs` says so), then `node scripts/compress-models.mjs` and `python3 art/phone_pictures.py beach`. The second makes the smaller pictures and shadows that phones get; the first makes their lighter plants, as in the
[Garden](../garden/README.md#on-a-phone); `npm test` says if it was missed.

The sea (`src/beach/beach-sea.ts`), the grain of the sand (`beach-sand.ts`) and whatever flies (`beach-spray.ts`) are drawn by shaders. The
shape of the water's edge is worked out twice, there and in `hazards.ts` (`tongues`): change both together.

There is no beach music yet: `src/preferences.ts` borrows the Bathroom's song. The sounds of the hazards are synthesised as they play.
