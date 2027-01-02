# Kitchen

One of the game's tracks, in solo play and in rooms: pick it with **Choose track** or open `/?track=kitchen`. Its ID is
`kitchen`. In rooms the server runs the hazards (`server/kitchen-race.ts`) and every phone draws what it says.

To work on it, run `npm run dev` and open `/kitchen.html`. `?at=0.5` starts half way round the lap, `?time=3` sets the
hazards' clock, `?hold` stops everything to look at it, and `?speed` measures how long pictures take. The page is not part of the
production build.

- `build-kitchen.mjs` holds the whole layout, in metres: the route, furniture, collisions and checkpoints. It writes
  `src/assets/kitchen/kitchen-track.json`. Run `node art/kitchen/build-kitchen.mjs` after every change. It prints the lap length, hard
  edges with a gap in them, drops that are not drops, and solids near the middle of the road.
- The edge of the road is always one of three things: tape, objects or a drop (at the hob, its flames). `route` says which, and
  `taped` swaps objects for tape. The worktops are wide enough to be the road by themselves: the wall behind, a drop in front, tape round the bends,
  and objects only at the jump, the sink, the ramps and where `leftOut` puts a few against the wall.
- Tape and arrows are Home Office's, in torn strips: green on stone and tiles, cream on wood, tomato red for arrows. In the fridge they stand closer together, one before each turn, up the bread board and down the cheese too.
- On the floor, cars can cross the tape but not the objects: the script plugs any hole between them. A car that cuts across to a later
  stretch is put back where it left; both are tested. Between two checkpoints it is not put back, so where that would gain ground the
  edge is objects: `test/kitchen-cuts.test.mjs` looks for any way left that saves more than 0.35 m.
- The fridge is one turn on one shelf: in on the left, round the milk, and down the cheese to the trolley, so the way out is in sight from the
  way in. Its road never runs over or under itself, and a test keeps it so. (It was once two loops, one above the other, and drivers saw both
  through the glass.) The shelf is solid white, with frost outside the tape. What a fridge keeps stands on a narrow shelf along the back, which hides no road. Its shell turns clear while the car is still on the ramp (`clears` in the script).
- Every ramp is solid from above and from its sides: `propped` draws what holds one up, and `filled` is what cars hit, as wide as the ramp. A new ramp needs one of them.
- The fridge's back, left side and door always stay in sight, so that a car is plainly inside one; its right side and roof turn to glass (`clears`).
- The `shortcut` goes up the cheese on to the toaster and down the forks to the trolley, past the whole fridge. The toast pops every
  six seconds and throws whoever is on the toaster. Whoever drives up and waits saves a little over a second on average: nearly five if it pops at once, and
  a car that has just missed it loses about one. Keep checkpoints off the stretch of road it leaves out.
- `build_kitchen_art.py` makes what the kitchen looks like from that layout, with its light baked in, as Games Room's script does. Run
  `/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P art/kitchen/build_kitchen_art.py` after every change of
  layout, with `-- --quick` for a draft. The models are in `kitchen_models.py` (the hob, the back wall and the worktop beside it),
  `kitchen_rest.py` (everything else) and `kitchen_bits.py` (toys, cleaning things and baking that line the road); it lists any shape or flat face that has none. `build_kitchen_things.py`, run the same way, makes
  what moves: the kettle, bag, bottle, rolling pin, knife and its carrot, toast and the loose spoons, eggs, peas, grapes and ice. After either, run `node scripts/compress-models.mjs` and `python3 art/phone_pictures.py kitchen`. The second makes the smaller pictures
  and shadows that phones get, as in the [Garden](../garden/README.md#on-a-phone); `npm test` says if it was missed.
- `build_menu_picture.py`, run the same way, makes the Kitchen's card for the menus, `src/assets/brand/kitchen.webp`, from the same models.
- What has grown or been baked is never one flat colour or a smooth shape: `lumps`, `dented`, `tinted` and `spread` in `kitchen_models.py` see to that, over the `food`, `crumb` and `dough` finishes. The pool of soap is a picture, painted by `src/kitchen/soap.ts` when the track loads.
- `make_textures.py` paints the stone, tiles, floor, frost, dough, skins and crumb, and `make_print.py` prints the packets and labels; every name on them is made up. Commit the exported files together with the layout.
- The burners' flames are pictures drawn in `src/kitchen/fire.ts` when the track loads. The steel rim round each burner shows how far
  it burns, and so does the red glow; the iron grates are solid. Nothing that stands out from a pan may hang over the road below a car's height.
- `src/kitchen/kitchen-render.ts` draws the room with the shared camera and cars, and Games Room's way with baked light. Driving, crashes and recovery are the Garage
  Shed's (`src/garage/garage-physics.ts`, `route-recovery.ts`); the camera and the help for stuck cars are Home Office's.
- `src/kitchen/kitchen-sounds.ts` makes the hazards' sounds from the same clock, through the shared audio (`src/audio.ts`). The preview page is silent.
- `src/kitchen/surfaces.ts` gives each surface its own movement of the car's body and sound of its wheels: steel bars, coated wire, tiles, wood, the scored chopping board, dough, honey, biscuits, the padded ironing board, cheese, frost, forks, china, the drawer, and soap and egg. It changes only the picture and the sound, never the driving. Polished stone is smooth. A new surface needs a line in its table.
- `src/kitchen/hazards.ts` has the rules, and `hazards` in the script their places. One clock of 24 seconds runs all of them, except
  that a car can knock the rolling pin. Loose things go home once nobody is near them.

| Hazard | Warning | What it does | The way past |
| --- | --- | --- | --- |
| Three burners | Clicks and sparks, then low blue gas and a dim red glow, 1.3 s | The glow turns bright: cars in it are toasted. They roll to a stop on their wheels, brown, blacken and smoke, and come back clean | The far side of the road; they light in the order cars pass them |
| Extractor fan | Lamp flashes, dried herbs and onion skins tremble, then they and the steam are drawn up into it | Once it pulls hard, lifts cars off as they reach the board, almost weightless: about 1.2 s of air in place of 0.4, at the speed they came with, and down again before the corner | Use it; it never holds a car back |
| Washing-up bottle | Always lies there, in the middle of the road, in its own pool | It is solid, and never moves. The pool of washing-up liquid round it is always there, and slippery | Pass wide on either side: the worktop is dry there |
| Ice cubes | The bag shakes, 1.2 s | Slide when hit, then melt into slippery spots | Between them |
| Dropped egg | Always lies there, in the aisle | Its white is slippery. Three whole eggs lie round it, and roll away when a car hits them | A dry lane on both sides |
| Rolling pin | Never stops | Rolls to and fro over the outer half of the dough, in the dip it has pressed into it. A knock speeds it up or stops it, and it soon finds its pace again | The inner half of the road |
| Kettle | Shakes, lid hops, 1.4 s | Steam shoves cars across the road, then the kettle swings round and it blows them along | Be late rather than early, by the wall |
| Toaster | Slots glow brighter, 2.4 s | Throws cars high over the forks, and sets them down facing along them | The road |
| Kitchen knife | Lifts by its handle and shakes, with a red line where it will fall, 1.4 s; the carrot is pushed on under it | Chops every 4 s: a car under it crashes, the carrot gets a round shorter, and rounds fly across the road. After six chops a new carrot rolls up. Lying on the board the knife is a low wall, and so is the carrot | The inner half of the board is always free |

The fridge's frosty shelf is ice: it takes half a car's grip for steering and none of its speed. Soap, egg white and melted ice are slippery and slow a car a little, honey slows (there are biscuits over half of it), and the rolled-out dough leaves floury tyre tracks, as soap leaves green ones. Peas, grapes, eggs and rounds of carrot give way: a car knocks them away and keeps nearly all its speed.
The sink's sides are solid under the worktop, so a car that falls in crashes there.
`test/kitchen-hazards.test.mjs` tries each of them, laps at every point of the cycle, and cars left standing all round the lap.
