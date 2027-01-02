# Nursery

One of the game's tracks, in solo play and in rooms: pick it with **Choose track** or open `/?track=nursery`. Its ID is `nursery`.
In rooms the server runs the hazards (`server/nursery-race.ts`) and every phone draws what it says.

To work on it, run `npm run dev` and open `/nursery.html`. `?at=0.5` starts half way round the lap, and `&time=4` sets the hazards' clock to 4 seconds.
`&off=40` moves the car to the right of the middle, in game units. `&seed=1` gives the baby the same day every time, `&look=4.5,1.4`
keeps the camera on one spot, in metres on the plan, and `&slow=.2` runs everything at a fifth of the speed. The page is not part of the
production build.

- **Books: thin ones are loose, thick ones are track.** `Book.0` and on in `build-nursery.mjs` lie on the road for a car to shove aside. They are lower than a
  car's roof, 2.7 cm at most (`thinBook` in `src/garage/loose-books.ts`), and a car that shoves one keeps most of its speed. A book that is part of the track or marks its edge stands
  at least 3.9 cm high and does not move (`thickBook`). `test/loose-books.test.mjs` checks both. The game draws the loose ones, covers and all (`src/garage/loose-books-view.ts`,
  `libraries` has each room's titles), so adding or moving one needs no light baked: run `node art/nursery/build-nursery.mjs`.
- `build-nursery.mjs` holds the whole layout, in metres: the route, furniture, collisions and checkpoints. It writes
  `src/assets/nursery/nursery-track.json`. Run `node art/nursery/build-nursery.mjs` after every change. It prints the lap length, hard
  edges with a gap in them, drops that are not drops, and solids standing in the road. The gaps it reports now are meant: the two ends
  of the shortcut, and where the road goes in and out of the ball pit.
- Each corner in `route` says what makes the road's edges up to the next one: `T` tape, `H` objects on the floor, `W` a low wall, `D` a
  drop, `O` open. The track is made of three things: objects, tape and hazards. A car may cross tape and drive on; the game puts it
  back if it cuts past a checkpoint. Keep `H` where two pieces of road run close together, and on the inside of
  any turn that is quicker to cut over the floor. The script fills open `H` edges with blocks, and
  `edges.py` turns those into toys and books, with none like another within a metre where it can.
- `tape.py` lays the tape and the arrows as Home Office's are, torn and lapped, in this room's colours: raspberry and teal on the floor,
  cream and yellow on the furniture.
- The shortcut goes straight on from the foot of the slide, over the bouncer. It is worth about two seconds to a fast car; a slow one
  lands in the soft toys behind it and loses more than that. Keep checkpoints off the stretch of road it leaves out, and that lane
  nearer to the hump than to the last bends, or the game takes a car in it to be further round the lap.
- The feet of the doll's house walls never fade, so that they can always be seen; the rest of the house does when a car is inside.
- `test/nursery-hazards.test.mjs` checks each hazard: its warning, what it does, the way past, and that it traps nobody.
- `test/nursery-cuts.test.mjs` finds the shortest way over the floor between any two places on the road, and drives each that saves more
  than 0.35 m, the Garage Shed's limit. It fails if the game lets one count. The shortcut is left out.
- `test/nursery.test.mjs` drives laps, the shortcut and falls, and looks for ways off the road. `test/nursery-stuck.test.mjs` drops cars
  all over the floor and drives them out again.
- Floor with toys all round it has no way out. `src/nursery/rescue.ts` lists such patches and puts a car that lands on one back on the road
  after 1.5 seconds, driving or not, alone and in rooms. The stuck test finds every such patch, and fails if a new one has no rescue.
- Driving, crashes and recovery are the Garage Shed's (`src/garage/garage-physics.ts`, `route-recovery.ts`); the camera and the help for
  stuck cars are Home Office's. The layout helpers and the plain renderer started from the Games Room draft's first version.

## Artwork

- `build_nursery_art.py` puts the room together, from `nursery-track.json`, and bakes the light. **After any layout change,
  run it too**; a test fails until you do. Commands are at the top of the file: `--quick` is a draft in a few minutes. Without Blender, `pip install bpy==4.5.18` for Python 3.11 runs it too: make `sys.argv` hold what comes after `--`. `--card` only renders the picture in the track menu, `src/assets/brand/room-nursery.webp`. `MODELS` says which
  named shapes have a model; the rest stay plain, and are listed when it runs.
- The models are in `furniture.py` (bricks, foam, the doll's house, the railway, rugs, walls), `edges.py` (the toys along the road, with
  `ZONES` saying which stretch gets which) and `moving.py` (the horse, train and whatever else moves) and `baby.py`. `pieces.py` has what they share.
- `ledges.py` is what lies past the two low walls: a window seat along the front and a toy shelf down the right. No car gets there. Keep it
  lower than about 0.18 m, or it comes between the camera and the road.
- `light.py` cleans the baked light. It smooths only between spots that are close together in the room and face the same way, so that one
  thing's light never smears into another's, and adds the soft bars and leaves of a window to the sun. `pack` lays out the light picture, each
  small thing in one piece, and `grazed` looks again at the sun where it only skims a round thing, or their shadows come out in blocks.
- Faces the camera can never see, inside or behind other things, are left out (`find_unseen` marks them, `leave_out` drops them after the bake). It makes room for more to look at. After a
  change to the camera's angle, build again.
- Two faces in one plane flicker as the camera moves. Where two pieces meet, make one a millimetre or so prouder than the other.
- Where the road goes on over a joint, as from a ramp to a brick deck, both edges are square and meet exactly (`joints` in `furniture.py`). A rounded edge or a lap
  of a few millimetres there bakes as a dark line across the road.
- `make_prints.py` draws the crayon drawings and the book covers on one sheet, `textures/prints.png`. Lettering is modelled, in Fredoka
  (`textures/Fredoka-SemiBold.ttf`, with its licence; overlapping strokes joined, or the letters tear), so that it is the same on every computer.
- Rugs and drawings are flat and drive like the floor. Their patterns lie side by side, not on top of each other, or they would flicker.
- `weld` keeps corners that are the same only once. The whole track must stay no bigger than Home Office's; a test checks.
- After the art script, run the two scripts under [On a phone](#on-a-phone).
- It takes its tools from Home Office without changing them: `making.py` and `build_office_art.py`.
- `make_textures.py` paints the sheet, the quilted mat, the knitting and the felt. The print on the sheet is pale on purpose: the shapes
  that hang from the mobile must stand out from it.
- `SUN_COLOUR` must match the sun in `src/nursery/nursery-render.ts`. The bubbles, the monitor's lights and the lullaby's button are drawn there.

## On a phone

After an art script, run `node scripts/compress-models.mjs` and `python3 art/phone_pictures.py nursery`. The second makes the smaller pictures and shadows
that phones get, as in the [Garden](../garden/README.md#on-a-phone); `npm test` says if either was missed. The crayon drawings and book covers, `prints`, are
the same on a phone as anywhere (`nurseryOnPhones` in `scripts/garage-models.mjs`): smaller, the thin gold frame round a cover turned white. The baby is as it was, on every screen: `nursery-baby.bin` is left
out of this.

## Hazards

`build-nursery.mjs` says where they are, `src/nursery/hazards.ts` what they do. Everything that moves runs off one clock that counts up from
the start, and what the baby does off that and one number, its seed. Cars change two more things: which bubbles have popped, and when the lullaby last played. Nothing hits the
same car again within 1.2 seconds.

| Hazard | Warning | What it does | Way past |
| --- | --- | --- | --- |
| The baby, in the crib in the middle of the room | Its hand comes out between the bars and drifts about, open, over the road, 1.2 s before it can take anybody. Nothing marks where it will strike | Snatches a car that stays near its hand for more than a moment (0.02 to 0.15 s, new for each reach), holds it a second or so and sets it down further on, rolling the right way | It never reaches the far side of the road. Keep to that, dash through while the hand is elsewhere, go between two reaches, or play it the lullaby |
| Ball pit | Seen well ahead | Drifts of balls lie across the whole road: they drag a car down and jostle it, but never stop it | Aim from one empty pocket to the next, or save boost to plough through |
| Rocking horse, behind the doll's house | It tips over the edge of its stage; strips on the floor show where the rockers land, every 2.4 s | Knocks a car across the lane | Go as they lift, or keep to the far side |
| Bubble machine, on the brick bridge | Bubbles swell at the machine, then drift across the road, one every 2 s | A car inside one floats slowly along the road for 1.4 s until it pops | Weave: at any moment part of the road is free |
| Spilt cream, changing table | A shiny white smear | No grip. Rolled nappies are a soft cushion | Steer round it |
| Baby bouncer, the shortcut | - | The faster a car goes off it, the further it flies | Take it fast or stay on the road |
| Toy train, level crossing | Lamps flash for 1.8 s and a barrier comes down, every 8 s | Throws a car clear of the line | Be early, or wait |

**The lullaby.** In front of the baby monitor on the long straight, at the edge of the road, is a button with a moon on it. A car that drives over it has the
monitor play a lullaby. The baby finishes what it is doing, takes its hand in, crawls to its bed and sleeps until 18 s after the button was pressed: its hand is in after
6.5 s at most, and a car is at the crib after 10 to 13 s. Everyone gets past, not only whoever pressed it. The button works again 40 s after it was pressed. The monitor's
lights and the ring round the button are green when it is ready; the lights go out one by one in lilac while the baby sleeps, and come on one by one in amber
until the button is ready. Notes rise over the crib while it sleeps. `babyLife` in `baby.ts` takes the times of the last two lullabies, and what follows depends on nothing before them.
The tune is our own (`tune` in `nursery-render.ts`).

Brick studs also rattle a car: they cost it a little speed, its body bobbles and its wheels clack, faster as it goes faster (`src/nursery/bricks.ts`;
the bobble and the clacks are only for show and are never sent to a room). The mattress bounces one that lands on it hard. The mobile
over the daybed is only to look at, and hangs higher than any car bounces.

The hand and the bubbles carry a car the same way (`carry` in `hazards.ts`): they move it themselves until they let go, and let go at once
if its driver presses Recover.

In a room the server runs them (`server/nursery-race.ts`) and sends the time, the seed, the popped bubbles, the last two lullabies and who is being carried by what
(`src/nursery/nursery-motion.ts`), under 90 characters in all; every phone works out the rest. Each race gets a new seed, so a rematch has a
different baby. Elimination never starts a round in the ball pit or within reach of a hazard. `test/nursery-race.test.mjs` runs whole races.

The balls (`src/nursery/balls.ts`) are only for show: thrown in anyhow, some of them piled two deep, glossy, each with the seam of its two halves, which shows it rolling.
They are hollow and light. The car's nose gets under them, so those it hits are knocked aside and hop, most by half a ball and now and then one by two, out to the sides, and any that comes between a car and the camera rolls aside, so that they never hide it; they bounce, knock on their
neighbours, climb over one another where they are squeezed, and drop when what they lay on goes. They stay wherever they come to rest: nothing draws them back, so over many laps the drifts wear into new shapes, and a favourite line slowly clears. What the pit does to a car depends on where the car is, not on any ball, so they
are never sent to a room and each player's balls roll a little differently.

## The baby

It lives in the crib and the road goes round it: along the front on a ledge of bricks, underneath, along the back, and last over the end of
the mattress, on the far side of a knitted bolster. It is never woken and never waits for anybody. It sits and plays, naps, crawls about and
lies down by the bars to reach out, in an order that is new every time, on whichever side it fancies. It is after the cars for about half of
its time: up to five grabs at each side, then across the mattress to another, with a short sit (where it waves) or, seldom, a nap between.

- `src/nursery/baby.ts` decides its day: `babyLife(spec, seed)` says what it is doing at any time, and `handAt` where its hand is. That is
  all the race needs, and it does not depend on what any car does.
- `src/nursery/baby-rig.ts` turns that into a pose. Its bones never change length, so its arm reaches as far as an arm does and no further;
  the places where it can reach (`reaches` in `build-nursery.mjs`) are chosen to suit. Hands and knees stay where they are put while it
  crawls. It looks at the car that is being watched. The test drives it for four minutes and fails if a bone stretches, a joint jumps, or it
  goes through the mattress or the bars.
- `src/nursery/baby-model.ts` draws it, as one skin over 28 bones (the last is its jaw; the skin over each eye goes with that eye's lid bone, so it blinks). `art/nursery/baby.py` models it and writes `nursery-baby.bin` and, beside it, `nursery-baby.webp`: the part of the model's own picture that its face, ears and scalp wear (the rest of its skin is coloured by corner, on a white band of that picture);
  `src/nursery/baby-bones.json` says where the joints are, for both.
  Its head is `art/nursery/baby-head.glb`, which `baby.py` fits to the body: "Baby Head Model" from Mint's free library
  (https://mint.gg/free-3d-models/baby-head-model), under CC0 1.0 Universal, no credit required, as its page said on 1 January 2027.
  The file is unchanged from the download (1,294,072 bytes) and carries no licence of its own, so this line is the record.
  Its body is `art/nursery/baby-body.glb`: "Realistic Baby" from the same library (https://mint.gg/free-3d-models/realistic-baby),
  CC0 1.0 Universal, no credit required, as its page said on 1 January 2027; unchanged from the download (1,406,620 bytes). It is
  modelled crawling and has no skeleton: `CRAWL` in `baby.py` says where the baby's joints are in it, and `modelled()` sits it up.
  While that file is there, its torso, arms and head are the baby's, and `baby-head.glb` is not used. Its hands, neck, neckline, seat,
  legs and feet are shaped by `baby.py` itself, which also grows its hair down to its nape (`hairline`).
- Keep the crib empty: it crawls over all of it.
- `handAt` says where the hand drifts and `inDanger` how near it is dangerous. A car it has taken hangs in its fingers: `grip` in `nursery-render.ts`
  says how the hand sits on it.
- To watch it, open `/nursery.html?seed=1&look=4.5,1.4&slow=.2`.

## Sounds

What a car hits sounds like what it is made of: `nursery-course.ts` gives each collider the word the Garage Shed's sounds go by (`src/garage/impacts.ts`),
so foam and bedding thud, wood knocks, books slap and the rest is hollow plastic. The hazards' own sounds are at the end of `drawHazards` in
`nursery-render.ts`: the crossing's bell and the train, the horse's rockers, a puff and a pop for each bubble, the baby before and as it grabs, and
the balls as a car ploughs through. Nobody has listened to them on a phone yet.
