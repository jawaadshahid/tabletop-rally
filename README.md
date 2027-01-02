# Tabletop Rally

See [operating decisions and beta reviews](docs/operations.md) for hosting, installation, accounts and the roadmap.

The game appears to drivers as **Ledge GP**.

The game opens on its main menu. **Solo** opens one screen with the track, the car and the number of opponents. With none it is a drive for your best lap. With one to three it is a race against [computer drivers](#computer-drivers), and the race mode and power-ups are chosen there too. The screen remembers what was last started; the first time it suggests Nursery or Garden. **Multiplayer** opens a new room to invite friends to. **Garage** stands the cars on a table: swipe, scroll, or use the arrows or the row of small pictures to turn to one, then confirm it. The same garage opens wherever a car is chosen. A link that names a track, such as `/?track=games`, starts driving at once. Pause a solo drive with the pause button or Escape to resume, change the setup or car, open settings or return to the main menu.

Drive Nursery, Garden, Beach, Bedroom, Garage Shed, Kitchen, Living Room, Supermarket, Bathroom, Games Room or Study solo, or race up to four drivers in Lap Race and Elimination. Study is the track called Home Office in the code and guides.

## Garage Shed

Garage Shed is available in solo, Lap Race and Elimination. Open `/?track=garage` or pick it from Choose track. Choose any of the thirteen Blender cars in the garage, from the main menu or while paused. In rooms, choose before joining or press your car’s picture in the lobby. Each car uses its driver’s room colour. The mower blade, pressure washer, home gym, spills and loose props use the Blender export described in [art/garage/README.md](art/garage/README.md).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for branch, testing and [pull request readiness](CONTRIBUTING.md#pull-request-readiness) guidance. Keep work-in-progress PRs in draft. Authorised contributors can merge finalised PRs after the author checks and CI pass; independent review is optional.

## Development

Use Node.js 22.18 or newer.

```sh
npm ci
npm run dev
npm test
npm run build
npm run preview
```

### Start a network driving test

Run `npm run dev:network` on a trusted network. Vite opens the game locally. On a phone connected to the same Wi-Fi, open the **Network** address printed in the terminal. Both addresses default to `/?rtt=80&metrics=1`. Look for **80 ms** under the track name and the **Reset metrics** button. Turn and release the steering to collect samples.

Use `/?rtt=0` for a comparison with no added delay, or `/?metrics=0` to hide the panel. Room invites keep their own settings. With ordinary `npm run dev`, `?metrics=1` alone leaves you in offline solo. Include `rtt` to start network practice.

### Mower chase preview

A rough first try at the campaign's mower chase, to find out whether being chased is fun before anything is modelled. Run `npm run dev` and open `/mower-chase.html`. A mower built of boxes comes down the Garden's road behind you, from the grid to the mouth of the ants' nest, where it cannot follow. It speeds up when you get away and eases off when it is close, so it is always in the picture. If it reaches you, it rolls over the car, chokes, throws it up out of the grass box and shuts the lid on it: a little over two seconds, and once you have seen it, pressing the gas again cuts it short. After three catches each further try is a little easier. **Try again** or Enter starts over.

- `?pace=1.1` makes the mower a tenth quicker and `?pace=.9` a tenth slower. `?part=.6` starts six tenths of the way to the nest. `?fps=1` shows the pictures drawn each second and the slowest of them, under the timer.
- The rules and their numbers are in `src/campaign/mower-chase.ts`, the timing of the catch in `src/campaign/mower-catch.ts`, the road it runs on in `src/campaign/mower-run.ts`, and the page in `src/campaign/mower-chase-page.ts`. `test/mower-chase.test.mjs` drives it.
- No menu leads to the page. It is built and served at `/mower-chase.html` so that it can be tried on a phone from a [Render PR preview](CONTRIBUTING.md#test-a-track-on-render).

### The long grass preview

The mower chase seen from just behind the car, and the first half of the campaign's finale. Run `npm run dev` and open `/long-grass.html`. The car drives itself down four mown stripes of a long lawn with the mower behind it, and the driver only steers left and right, anywhere across the stripe. The three U-turns at the ends of the stripes are taken for the driver and shown from outside the bend.

- The mower never stops gaining, a little faster on each stripe, and it has the car when it reaches it. The header shows how far behind it is. Only **Boost** goes faster than the mower.
- Flower pots, mole hills and rakes stand in the way. Passing one closely without touching it is a close shave: it fills a quarter of the boost meter and puts the mower back. By itself the meter only creeps back to a third, which is enough to fly a drop, so the speed to get away has to be earned by driving close to things.
- Hitting something knocks the car back and the mower lunges closer. From a fresh start two or three hits in a stripe are a catch; a driver who has left the mower well behind can take one more.
- Drops cross the stripe. Hold **Boost** to fly over one, or steer round a drop that leaves a gap. Fall in and the mower catches you. A jet pack picked up on the way gives one **Jump**, which clears drops, mole hills and rakes, but not pots. Two can be carried.
- A catch sends you back to the start of the stripe you were on, with a full meter and the mower back where it started. After three catches the whole run slows a little each time.
- An escape under 0:44 is gold and under 0:48 silver; any other escape is bronze.
- `?pace=1.1` makes the whole run a tenth quicker and `?pace=.9` a tenth slower. `?fps=1` shows the pictures drawn each second. The game's own drivers show three ways of playing it: `?demo=1` shaves everything and wins gold, `?demo=steady` keeps clear of things but uses its boost and wins silver, and `?demo=careful` only dodges and is caught up. `?demo=still` shows a driver who never steers being caught, and `?demo=dry` shows one falling into a drop.
- The rules, the stripes and their numbers are in `src/campaign/long-grass.ts`, the game's own drivers in `src/campaign/long-grass-pilot.ts`, the scene in `src/campaign/long-grass-render.ts` and the page in `src/campaign/long-grass-page.ts`. The mower's engine, its clippings and the red edge are shared with the first chase in `src/campaign/rough-mower.ts`. `test/long-grass.test.mjs` drives it.
- The lawn is a place of its own, made of the Garden: `garden-pictures.ts` takes its grass, soil, bark and stone out of `garden-room.glb`, `src/garden/garden-light.ts` has its sun, its sky and its plants' material, and `wild-grass.ts` grows the tall grass, the hedge and the sky for this and for the flashback's last straight. The mower is the Garage's own (`real-mower.ts`). `chase-view.ts` says where the run is seen from as the mower closes, never from inside it. With `?finale=1` the run ends where the rest begins: past the banner the lawn is a copy of the bend of the Garden's road where the towing starts (`finish-place.ts`), the car pulls up in front of Nine there, and the view climbs to the campaign's own.
- No menu leads to the page. It is built and served at `/long-grass.html` for the same reason as the mower chase.

### Campaign preview

The whole campaign in rough. Run `npm run dev` and open `/campaign.html`. It opens with the comic: Ace says that Nine sank in the pond, and you were there and know better. Then it plays what you saw as an old film: half a lap of last summer's final, and, once the mower comes, a last straight that is a place of its own: the wild patch, left long for the bees and cut once a year, which is why there is a deadline. Then comes the house: nine rooms and two trips out, each with a race, a task and a boss, told in placeholder sketches. The finale starts with the run down the stripes (`/long-grass.html?finale=1`) and ends in the Garden. The two are pages of their own, and meet in one place: `finish-view.ts` lays the lawn's ragged end over the Garden's gravel as well, and `finish-still.ts` keeps the first page's last picture, in the browser's session, for the second to load behind. Move one and the other has to move with it: `test/long-grass.test.mjs` holds the two together.

- Nothing is skipped. Finishing a room's race opens its task, winning the task opens its boss, and only beating the boss opens the next door; a star is enough each time. What is shut says what to do. A save from before this keeps every room up to the furthest that it has a star in (`openRooms` in `house.ts`). After three losses in a row a task or a boss gets easier, for two stars at most; the numbers are called `eased`. Beating the Kitchen's boss opens the Supermarket. A piece of a holiday ticket at the edge of the road in each of the nine rooms opens the Beach, after the finale. Stars stay in this browser.
- The comic has a strip before and after every event. Each is shown once, when it is first due, and can be skipped; `beats.ts` has the order, and `captions.ts` the story they keep to. "Story again" on a room's card tells all of that room's so far, and on the Garden's the ending. `garden/found` belongs between the finale's run and its tow and is not shown there yet: the note is where `campaign-page.ts` starts.
- `?all=1` opens every door and event, and the house then has a button to shut them again. The house has a way back to the main menu. `?room=` with a track's ID opens a room whose door is open, and `&event=race`, `task` or `boss` goes straight to one. `?fresh=1` forgets the stars, `?fps=1` shows pictures a second, `?hitches=1` lists each picture that came late and what the phone was busy with, `?opening=1` plays the opening, and `?demo=1` (or `careless`, or `onward`) with `&skip=` and a number of seconds has the game drive.
- Everything runs on the device. `src/campaign/events.ts` runs the server's own race code, with the campaign's races and collecting tasks over it. The other tasks and bosses are in `rules.ts`, and whatever chases the car is `chase.ts`. A car that comes off a raised part of the road is put back on it after half a second (`on-boards.ts`), on the rooms’ own roads as well, which their races elsewhere in the game leave to the driver (`boarded-rooms.ts`). The house is `house.ts`, the opening `opening.ts`, and the computer drivers `pilot.ts`.
- `campaign-page.ts` is the page. From the Bathroom on, `room-view.ts` draws a room with the renderer that online rooms use. `thing-view.ts` draws the trolley, the pool lines, the notes and the rest out of plain shapes. `wave-view.ts` draws the Bathroom's breaker and the Beach's big wave, with the light of the Bathroom's puddles and the froth of the Beach's sea. The sketches are in `strips.ts` and `more-strips.ts`, and the words under them in `captions.ts`. `opening-page.ts` directs the flashback. `last-straight.ts` is what happens on its last straight, `meadow.ts` draws that and `final-day.ts` puts the bunting up. It starts on a copy of the spot of the Garden where the mower comes, made of the Garden's own faces (`last-corner.ts`, `last-corner-view.ts`), and the camera comes down there from where the race was seen. Ace is held behind Nine there, however Nine is driven, and the last scene (`acts`) has the line, a look in the wing mirror at the small car that has stalled, which is the player's own, and Nine turning back for it. Ace is not in that scene: that he saw it and drove past is kept for the Games Room's television (`television-final.ts`). The small car ends up safe on a patio beside the road. `real-mower.ts` puts in the Garage's own mower, which `art/campaign/export_mower.py` exports from `art/garage/props.blend`. The finale has the same one.
- Steering is the game's: the stick, or the bar for whoever chose it. The pause menu has the choice.
- The Bedroom's boss is quiet driving until the noise bar is full. Then `giant.ts` takes over, and the event is lost: the sleeper throws the duvet open and sits up, gets out of bed, walks over to the car, which waits, and picks it up. There is no getting away. `giantRules`, at the top, has the numbers, and `thrownOpen` in `src/bedroom/sleeper.ts` is how the duvet folds. The giant is drawn once behind the loading screen (`warm` in `giant-view.ts`), or a phone would stop to build the shaders just as they wake. `giant-view.ts` bends the model, which `art/campaign/build_giant.py` makes out of the Bedroom's own sleeper. `?wake=1` with `&room=bedroom&event=boss` wakes them at once, or after `&skip=` seconds.
- The Nursery's boss is `baby-boss.ts`, with its numbers at the top. On the first lap the baby throws toys and grabs at cars from its crib (`awake-baby.ts`). After the crib, in a short scene, Ace charges the side of it from inside: it shakes, drops, and lets him and then the baby out (`gate` in `babyRules` has the timing). Then on the last lap the baby waits in the ball pit with both ways out blocked. Five yellow rings lie on the balls, and five more drop in elsewhere once those are done (`buried` and `more`). Any part of the car over any part of one has up what is under it, at once (`overRing`): the balls fly, the ring bursts, green for the dummy and white for a toy, and the toy stays there. The dummy is the last or the last but one of the second five; facing the baby with it aboard puts it to sleep. One touch in the pit ends the event. `/campaign.html?room=nursery&all=1&event=boss` goes straight there, and with `&demo=1&skip=57` to just before the first scene.
- The Study's task and boss each run on a layout of their own, not on the road of its race: `layouts.ts` lays a road, fences and surfaces over the room as it stands, in code, and `thing-view.ts` draws them, so nothing is modelled or baked for them. The task is on a line of listing paper from the cabinet to the shredder, with a road that turns off before the slot, down a slide and back up a plank, for whoever would sooner go the long way round; the boss has a floor fenced in with rulers. The race, and the Study online, are unchanged.
- The Study's task collects the pieces of a torn photo, which ride the paper to the shredder (`paper-feed.ts`, with its numbers at the top). The car starts out on the paper and is carried by it too, so it is driven against the paper, which gets faster all the time (`feed.speed` to `feed.fastest` in `layouts.ts`), across it to each piece, and round the staplers and rubbers that ride it with them and are solid. A piece that reaches the slot is lost. A car that reaches it is wrecked and put back up the paper, and the last piece it took goes in after it. What to do is on the card and in the countdown; in play only the first piece that the shredder takes back is put into words. `torn-photo.ts` tears `src/assets/campaign/last-summer.webp`, which is a frame of the flashback; one corner is always missing, the one with Ace on it, and the small car in it is given the player's paint in the comic. Pieces that the shredder got are taped back in as strips in the comic that follows.
- The Study's boss is `cat-boss.ts`, with its numbers and its rounds at the top. On the fenced floor there is a ball of yarn: push it to the cat and get out of the ring before it closes. The cat lands on a car inside the ring, or else on the yarn. In later rounds it comes for the yarn, and then for the car, which has to stop in the green ring by the yarn and leave it the yarn instead. A car that it lands on is thrown over as by the race's cat (`swat` in `src/office/cat.ts`), and so is one that comes within reach of its paws, which needs no pounce: the red outline in front of it is how far they reach. It is solid (`shoveOff`, which the race's cat now uses for the same push as before). What to do is drawn on the floor (`marks` and `things`), and the only line said in a clean fight is the one when it starts to come for the car. The Study's own cat, in races and online, behaves as it did. `/campaign.html?room=desk&all=1&event=boss` goes straight there.
- Seven more rooms have a task or a boss on a road of its own, laid in code over the whole room as it stands: one file a room in `src/campaign/layouts/`, listed in `room-layouts.ts`, most made with `floorRoute` in `layouts.ts` (a road bed, a line or a solid red-and-white kerb down each edge, arrows that show the way, a white line where the car starts, and boards with rails where it goes over something). Each uses the race's own road pieces in another order or the other way round and is about as long as the race's lap; while one is on, the race's tape, paint and chalk are hidden (`showRaceRoad` in `room-view.ts`), except the Beach's lines, which are part of the sand, so its roads cover or cross them. The race keeps the room's own road. They are the Nursery's bubbles (the lap backwards with links over the open floor, thirty bubbles that drift), the Bathroom's dry run (the floor backwards, a board up the hairbrush, the shower from its far end) and its wave (basin, shelf, bath, two bridges and back up to the plughole), the Kitchen's egg (from the egg box over the floor, the table and a plank to the frying pan, the egg on the car's roof, off it at the third knock and cold after 72 seconds: `egg.ts`, drawn by `egg-view.ts`; the fried egg in the room's own pan is taken out for it, and is what the one on the car turns into there: `pan-egg.ts`) and its dinner rush (the race's lap the other way, once), the Garage's gym circuit (from the treadmill along the gym floor, up the scooter's lane, down the slalom, along the front and home on raised boards to the treadmill) and its vacuum (the gym floor, the slalom backwards, a bridge home), the Garden's bee line (the sweeps backwards, the lawns, then the climb, the tree and the slide; nine jars at the road's edge), the Supermarket's shopping (twelve groceries in the order of a list drawn on screen: `shopping.ts`) and its trolley (once round the whole shop), and the Beach's shells (the lap backwards on a causeway, twenty-four shells) and its tide (one long lap between high places). Each has a test file, `test/campaign-<room>-layouts.test.mjs`, which drives it. The Kitchen's, the Nursery's and the Study's boards are shaded as their floors are, softly and worked out as they are laid (`roomShade` in `soft-shade.ts`), and only what moves casts a hard shadow on them. A road must keep the car where the camera can see it: nothing tall between the two.
- The Games Room's task ends in `hockey.ts`: once the houses are down, or their time is up, Domino lifts the car on to the air hockey table, and it has to win a match. Its boss is `pool-boss.ts`. The cue always aims at the car, the lines show where the shot will go, and a ball whose line reaches a pocket goes in. The numbers are at the top of each file. Both put the puck, the balls and the cue where they want them through `GamesClock`; in races and online those run as before.
- The Living Room's task is `car-band.ts`: Ode to Joy, played on the piano's keys, the record and the strings down the long straight. The piano has the first line as it is and then a quicker variation in runs and leaps of two notes to a beat, and the guitar has another bar of one; the seed chooses the bars (`figures`), so no two tries need be the same. There are 54 to 58 notes, and 55%, 72% and 92% of them are one, two and three stars. The tempo, the catch and the stars are in `bandRules`. The rules place the camera: the keys run up the screen of a phone held upright, or across a wide one, and after the piano the view turns with the road, so that the strings are lanes ahead of the car (`turning` in `room-view.ts` brings the room's camera round). The notes are made in `campaign-page.ts`, the room's own song is off meanwhile, the vacuum is parked and the loose books are off the floor.
- The Living Room's boss is `lava-boss.ts`, drawn by `lava-view.ts`. The cushions, books and boxes are added to what the car drives on, for this event alone, through `livingRace(…, more)`. Safety is how high the wheels are, not a circle on the road. A cushion holds a car for a couple of seconds and then sinks for good. A car that loses a life to the lava blackens and smokes as one does on the Kitchen's hob, from the same code (`src/kitchen/burnt.ts`), and sears with a hiss of its own (`lava-sounds.ts`): that is only how it looks, and `lavaRules.black` is how long it lasts. The numbers are in `lavaRules`.
- The Kitchen's boss is `crockery.ts`, drawn by `crockery-view.ts`. Each plate, bowl and mug is turned from one line down its middle, and its pieces are cut from the same line, so they fit together. The pieces' tumbling is only for show: what counts is whether the car was in the ring as the dish landed. The shapes are in `turned`, the glazes in `glaze` and the timing in `rush`.
- The Garage's task is `workout.ts`: weights to dodge on the treadmill, which speeds up and slows down, then once round its own circuit, over two rows of dumbbells on the boost, past rolling plates, between more dumbbells, under bars that are dropped and past swinging kettlebells, and back on the treadmill for a sprint. `circuit` in `layouts/garage.ts` says where each stands. Its boss uses the room's own robot vacuum: `gym.ts` lets the campaign say where that is (`RogueRobot`), and its lights flash red. A car that it catches goes in under it and is spat out just ahead of there (`swallow.ts`, `vacuum-view.ts`, `vacuum-sound.ts`), and it waits, in a ring that closes, until the car has the lead that it started with, or for four seconds. In races and online the vacuum runs as before.
- The Garden's task is `honey.ts`: the bees are quicker than any car, and stop only to eat honey from a jar that has been knocked over. `props-view.ts` draws the jars and the gym's weights.
- The Games Room's and the Garage's bosses each end in a short scene the first time they are won, before the result (`won-scene.ts` for what happens when and the camera, `won-scene-view.ts` for the drawing). The black hops off the table onto the remote and the television shows last summer's final, with Ace driving past Nine and the small car (`television-final.ts`), which nothing in the story says before then; the vacuum fizzes out, and gold tracks lead from where the mower lay out of the open door. The win is kept before the scene starts, a tap or Skip goes on from it, and "Story again" in the room shows it again. Whoever has seen it gets a shorter comic after it (`afterScene` in `captions.ts`); whoever skipped it early gets the whole one.
- The finale is `finale` in `rules.ts`. Nine is towed past Ace, who has stalled in the grass. The mower has stopped, and starts for him. Nothing says what to do: an arrow shows the way out, and the driving decides. Turning round, or backing up, drops the rope; fetching Ace brings the boost back, because he pushes. Driving on well past him, or sitting still until the mower is nearly there, has Button go back for him instead, and the comic after it differs (`garden/left` and `ending/left`), as does the Beach's (`toldAs` in `strips.ts`): Ace keeps his distance there until somebody has gone back for him. The choice costs no star, but the road on is the harder one: with no push and no boost, the mower throws clods of turf down on the road ahead, with a ring where each will land, and each that lands on the car costs a life. `?demo=onward` has the game drive on. Nine is Redline, which has a 9 on its bonnet, roof and doors. After his year in the grass he is `lost-nine.ts`: rusted, without his left mirror, a rear wheel and the spoiler that stopped the mower. `art/campaign/export_lost_nine.py` makes that out of Redline's model, so run it again if Redline changes.
- `test/campaign.test.mjs` has computer drivers play every event. Nobody has tuned them by hand yet.
- No menu shows the page. The one way in from the game is hidden: on the home screen, tapping the line "No racing indoors." opens it (`.home-secret` in `index.html`); it looks and reads as the line alone. It is built and served at `/campaign.html` so that it can be tried from a [Render PR preview](CONTRIBUTING.md#test-a-track-on-render).

### Solo network practice

For new tracks and changes that affect driving, follow the [track driveability check](CONTRIBUTING.md#track-driveability-check). Compare `rtt=0` and `rtt=80` with `metrics=1` on both runs.

Run `npm run dev -- --host` and open `/?track=desk&rtt=80&metrics=1` on the Vite address. This starts a one-driver practice room automatically. The number on the HUD is added round-trip time in milliseconds. Each control and recovery travels for half that delay, and each incoming snapshot travels for the other half. The local server runs the usual physics, snapshot schedule and playback buffer. The car keeps moving while menus are open. Practice replaces the solo lap timer.

- Omit `rtt` for normal solo. Use `rtt=0` for the real room pipeline with no artificial delay. Try 80 and 150 on the same corner. Whole numbers from 0 to 500 are accepted. Choose track keeps the setting. Invites and production builds ignore it.
- Hold gas, turn, briefly brake and return to gas, then straighten. Compare the same manoeuvre after resetting metrics. The Steering row measures direction changes and releases through the displayed snapshot. It misses changes in thumb pressure within a turn and inputs overwritten before a snapshot. Interpolation can show motion earlier.
- Compare `/?track=desk&rtt=80&metrics=1` with `/?track=desk&rtt=80&metrics=1&jitter=30`. In development practice, `jitter` adds 0–250 ms to every twentieth incoming snapshot (about once per second while driving). Try 95 to delay more than one interval. Later messages wait behind it in order. Default is zero. Room invites and production ignore it.
- Remove `metrics=1` for a clear screen. Local network and device delays still apply. This does not simulate packet loss or a loaded host.

## Multiplayer race

1. Run `npm run dev -- --host` and open Vite's **Network** URL on your first device.
2. Select **Multiplayer**, enter your name and use **Invite a friend** to invite the other drivers. Each screen marks the local driver with **You**.
3. The host picks the mode and track in the lobby. Once all guests are ready, the host starts the race. During countdown or racing, any driver can select **Leave race → Back to lobby** to end the race and keep the group, voice chat and invite together. Only **Leave room** exits to the main menu. After the match, everyone can agree to a rematch or return to the lobby.

Use the Network URL even when creating the room from the development computer. The copied invite uses the address in the browser. Rooms also work with `npm run preview -- --host` after a build. The standalone HTML archive supports solo driving.

### Power-ups

Room races have five power-ups on the road, one of each kind, over calm, level stretches clear of the grid. Each has a place of its own on every track, the same in every race and suited to the road after it: the safety catch before a high stretch, the battery before a straight, the jet pack where the way is level and open. Each is a toy turning in a shaft of coloured light with sparkles rising from it. The ones there to be taken are pink marks on the corner map. Drive over any part of its ring to take it. It is back ten seconds later. What it was is told in the room's status line, and a ring under a car shows what it is carrying. A small mark at the left of the picture shows the driver the same, with a ring round the battery that goes down as its boost is used.

- **Boost battery** (a battery, yellow light) fills the boost and supercharges it. While it lasts, holding boost pulls harder, reaches about a fifth more speed than the usual boost and uses none of the usual charge. It holds six seconds of boosting, twice a full charge, and waits until it is used. Two flames show behind the car.
- **Safety catch** (a parachute, blue light and ring) puts the car straight back on the road after its next fall, once.
- **Oil slick** (a jerry can, purple light and ring) is carried until its driver presses **Oil**. It then pours out behind the car as it drives, in a black streak about 620 units long that lies there for fifteen seconds. It spins anyone who drives over it right round, sliding on the way they were going, once each. That goes for whoever poured it too, from a second and a half after the last of it is out.
- **Jet pack** (twin tanks, red light and ring) is carried until its driver presses **Jump**. A jet at each wheel throws the car forwards at about 480 units a second, a little faster than it drives flat out, and some 175 units up, over barriers, hazards and other cars. It turns right over once and comes down on its wheels about 700 units on, a second and a half later. The driver can steer in the air. Beneath a table it stays beneath it, and the jets set it down gently from any height. It does not skip any of the track: the road it comes down on counts if it is little further on than the car flew (a quarter, and 150 units). If it is further, or the car is off every road for a second, the car is put on the nearest road that it could have come to. In Elimination nobody goes out for being left behind in the two seconds after it.
- **Air horn** (a can with a trumpet, green light and ring) is carried until its driver presses **Horn**. It spins out every other car within 200 units on the same level, about five cars long, whichever side it is on, just as oil does. A car up on its jets is out of it.

Oil, jets and horn each have a button, over the pedals, while the driver carries them. The newest is the biggest. On a keyboard Space uses the newest, and 1, 2 and 3 use the oil, the jets and the horn.

Where a table goes see-through for a car beneath it, the power-ups and oil on it go too, so that they are not taken for something on the road below. Computer drivers take power-ups as they pass and do not aim for or avoid anything. They pour their oil when another car is close behind, sound the horn when another car is close and use their jets where a leap would bring them down on the road. The host switches power-ups under **Power-ups** in the lobby; new rooms start with them on. Solo drives have none. The rules are in `src/power-ups.ts`. The drawing, shared by every track, is in `src/power-up-view.ts`, the toys in `src/power-up-models.ts`, the oil in `src/oil-streaks.ts` and the smoke of the jets in `src/jet-smoke.ts`.

### Computer drivers

Pick one to three **Opponents** on the **Solo** screen to race computer drivers. The server runs the race in a room, as it does for friends, but the driver never sees one: **Start race** goes straight to the countdown, with no name to enter, lobby, invite or voice chat. The room's address carries the choices (`cpu`, `mode` and `powerUps`), so reloading a race the server has dropped starts it afresh. If the server restarts mid-race, as it does on a deploy, the game says that the race was lost and **Race again** reloads it with the same setup. Afterwards **Race again** keeps the same opponents and **Change setup** returns to the Solo screen. It needs a connection to the server, so the standalone archive offers only the solo drive.

Each computer driver has a name picked at random from `server/ai-names.ts`, never the same as another in the room when it is seated, and an **AI** tag beside it.

The host chooses how many there are in a room for friends under **AI racers** in the lobby: None, 1 or 2. The setting appears once a friend has joined, since racing them alone is what **Solo** is for. If the friend leaves, it stays while any computer drivers are seated, so that the host can remove them. They take only the places people have left free: with one friend in the room the most is two. Choosing fewer frees places, and the invite comes back. A room with a person and no computer drivers needs a second driver to start, as before.

The server works a computer driver's steering, gas and brake, and the race moves its car exactly as it moves a person's: the same handling, the same falls and recoveries. One that is jammed for 2.6 seconds is put back on the road, and so is a person's. In the Garage Shed that is in races alone, where there is no Recover button, and a person's car is only moved after 2.6 seconds on the gas or boost: not while it stands, brakes or backs up, nor on the treadmill or in the shop vacuum's pull. A computer driver holds a lane, slows for bends, goes round a slower car ahead and backs out when stopped. It does not boost, drift, take shortcuts or look out for a track's hazards. Each has a pace of its own. Of three, the first is the one to chase, the second the one to race and the third the one to beat: their laps are about 5%, 15% and 28% slower than a computer driver at full pace, which laps the Bathroom and Garden in about a minute and the Garage Shed in about a minute and a half. A fall can still shuffle them. A race with one computer driver gets the middle pace, and with two the quickest and the slowest.

- **Lap Race** ends when every person has finished. Computer drivers still on the road are placed in the order they are running. One that finishes first waits for you.
- **Elimination** does not make you watch computer drivers settle a round among themselves. When no person is left in a round, the computer driver leading it wins it and the others lose a life. When every person is out of lives, the match ends and the computer drivers are placed by the lives they have left.
- The room closes when the last person leaves it.

### Elimination lives

On the starting grid, the host can set each driver’s starting lives from 1 to 10 (default 3). Everyone sees the allocations before confirming readiness; changing any allocation clears previous confirmations. The chosen counts apply to all tracks and are kept for rematches. To change them after a race, return to the lobby. A permanently departing driver’s allocation is cleared, while reconnecting drivers retain theirs.

### Elimination boundary

Before each round, the server selects one common boundary shape from the active drivers’ gameplay viewport sizes. The original 760 × 427.5 area stays constant; the shape can range from 1:3 portrait to 3:1 landscape, balancing the widest and tallest screen ratios. The full boundary remains visible on every screen. Turning or resizing a device during a round changes its displayed fit but not the elimination limits; the latest reported sizes take effect in the next round. Drivers who are out of the match do not influence the next boundary. Rooms with a missing viewport report retain the original 16:9 boundary for compatibility.

### Room voice chat

Before public release, review the [pre-launch checklist](docs/pre-launch.md) for voice eligibility, age checks and profile privacy.

Open **Voice chat** in a room and choose **Join voice**. The browser requests microphone access, and the microphone starts muted. Each driver can mute their microphone or mute individual participants locally. Leaving voice or disconnecting releases the microphone. Voice shares room membership with the race and sends audio over WebRTC.

Voice requires HTTPS on phones. When no coturn server is configured, joining voice uses [Cloudflare STUN](https://developers.cloudflare.com/realtime/turn/) for public address discovery. The discovery service sees the user's IP address and does not carry audio. Set `RALLY_STUN_URLS` to a comma-separated list to override this default or an empty string to disable STUN. Configuring coturn disables the default STUN service.

#### Cloudflare TURN on Render

For Wi-Fi and cellular networks that block direct audio, create a [Cloudflare TURN key](https://developers.cloudflare.com/realtime/turn/generate-credentials/) under **Realtime → TURN Server**. On the Render game service, open **Environment** and set both server variables.

| Variable | Value |
| --- | --- |
| `CLOUDFLARE_TURN_KEY_ID` | TURN key ID |
| `CLOUDFLARE_TURN_API_TOKEN` | Secret for that TURN key |

Save and deploy. Keep both values out of source control, browser configuration and logs. The server requests one-hour credentials on joining voice and refreshes them five minutes before expiry while joined. Browsers can still use direct connections. If either setting is absent Cloudflare TURN stays disabled. If the API fails, voice uses available routes and retries credential retrieval after a minute.

Test with two drivers on separate networks. Check the selected candidate pair in browser WebRTC diagnostics for a `relay` candidate when direct paths are blocked. Monitor [Cloudflare usage](https://developers.cloudflare.com/realtime/pricing/) as anyone who can join a room and opt into voice can obtain temporary credentials.

#### Optional coturn configuration

For a self-hosted relay, configure `RALLY_TURN_URLS` with comma-separated TURN URLs. Set `RALLY_TURN_SECRET` to the matching coturn REST shared secret on the game server, which issues short-lived credentials to joined drivers. Without relay configuration, peers need a usable direct route. Test across Wi-Fi and mobile data before relying on voice for remote sessions.

## Controls

| Action | Keyboard | Touch |
| --- | --- | --- |
| Steer | ← / → or A / D | Push or tap the ring on the left |
| Accelerate | ↑ or W | Gas |
| Brake / reverse | ↓ or S | REV |
| Boost | Left Shift | Double tap Gas and hold, or press the top of the Gas pedal |
| Use oil, jets or horn, in a room race while carrying them | Space for the newest, or 1, 2, 3 | Press Oil, Jump or Horn, over the pedals |
| Recover | R | Recover car |

**Steering stick** — Touch screens steer with a ring, in solo drive and in rooms. Push or tap it on the side you want the car to go on screen, and the car turns to face that way and holds it. A thumb in the middle steers nowhere. While reversing, an aim behind the car backs it that way. Gas, REV, boost and drifting are unchanged. To steer with the bar instead, open Settings, then Controls, and pick Bar. The choice is kept in the browser. In a room the ring sends the direction and the server steers the car towards it, so a slow connection delays a turn but does not make the car weave.

Slide between pedals without lifting your thumb. Boost includes acceleration. A full charge lasts about three seconds on the ground. Release boost to recharge.

For a tighter turn, tap Brake as you steer into a corner at speed. On desktop, keep Gas held while tapping Brake. On touch, tap REV and slide back to Gas or Boost. Keep turning to hold the slide. Straighten up or ease off to regain grip gradually. The game gently countersteers during a slide.

Drifting requires a brake tap even at full steering lock under boost. Braking at normal top speed or faster briefly locks the wheels even on a straight. Only sideways slides earn extra charge while boost is off. The desktop meter shows the remaining boost in the lower right.

**First-drive hints** — In solo drive a new driver is shown one small arrow at a time, at the control it is about and clear of the road. On touch screens the first points at Pause, with a picture of the ring being swapped for the bar. The next points at the boost strip on the Gas pedal, where a thumb presses and holds. With a keyboard, a Shift key is shown over the boost meter. A screen reader gets the same hints in words. A hint goes for good once the driver has done it, or after it has been shown three times. The steering hint is shown once. This browser remembers what has been shown; clearing site data starts the hints again.

**Best laps** — In solo drive the HUD shows the fastest lap ever driven on that track, from the start of each visit, and "New best" beside "Lap complete" when a lap beats it. Each track has one time whatever car set it, since every car handles alike. A track's time starts again by itself when its road is changed: its route, heights, checkpoints or line. **Settings › Profile › Reset best laps** clears every track's time. The times live in this browser only; clearing site data removes them, and deleting a profile does not. Room races and network practice do not set them.

## Implementation

All tracks use PlayCanvas with WebGL 2. Physics advances at 120 Hz. The server runs the same track simulations for practice, Lap Race and Elimination.

## Adding tracks

[Standard track additions](CONTRIBUTING.md#choose-the-scope) need no separate maintainer decision. Choose an unused ID and keep existing tracks intact.

Define the route with `defineCourse` in `src/route.ts` and register the ID and course in `src/courses.ts`. Add the race simulation in `server/rooms.ts`, a room renderer in `src/main.ts` and a solo adapter in `src/solo-drive.ts`. Keep the same track ID on the wire. Run the [track driveability check](CONTRIBUTING.md#track-driveability-check) and test lap order, restarts, camera bounds and four-car grids.

Each thing a car can hit sounds like what it is made of, going by its name in the layout. Add new names to `src/garage/impacts.ts`; `test/material-sounds.test.mjs` lists any that are missing on the indoor tracks. Give anything that moves a sound of its own in the track's renderer with `hazardSounds` and `hazardVoices` from `src/audio.ts`. Phone speakers play next to nothing under about 400 Hz, so do not rely on a low note alone.

## Hosted playtest

Use one Node.js 22.18+ web service for both the built page and the WebSocket rooms. Rooms live in process memory, so run one instance for this playtest.

| Service setting | Value |
| --- | --- |
| Build command | `npm ci --include=dev && npm run build` |
| Start command | `node server/start.ts` |
| Health check path | `/healthz` |

The server listens on the host-provided `PORT`, or 8080 locally. For a local production smoke test, build and run the start command, then open `http://localhost:8080`. The host should provide HTTPS and forward WebSocket upgrades on the same hostname. Deploys and restarts close active rooms.

For the remote playtest, open the public HTTPS URL on one phone, create a room, and open the invite on a second phone with Wi‑Fi off. Complete a race and rematch, checking steering response, remote-car motion, countdown and finishing order.

### Hitches on a phone

Add `hitches=1` to a campaign, solo or room link. A small list under the map shows how many pictures a second the phone draws, the size it draws them at, and each one that came late: when, how long it took, and what the game had just asked for (a shader, a picture sent to the graphics chip, a change of size, a song to unpack). "Nothing new asked for" means that the phone itself was busy. An iPhone in Low Power Mode, with a yellow battery, draws 30 a second whatever the game does.

### Multiplayer timing playtest

Add `metrics=1` to the online room URL (for example, append `&metrics=1` to your invite link). The panel shows snapshot-arrival gaps, render-frame gaps, approximate total and longest continuous hold at the latest snapshot, the current playback buffer target, and steering delay. Steering delay is measured from sending a steering change to rendering the first buffered snapshot marked with that input. This is a proxy for visible response: interpolation can show a response sooner, and very short inputs can be superseded before appearing in a snapshot.

Steering p95 and p99 show the slower confirmed changes. Touch → send measures a joystick direction event to queuing the input, before any simulated transit. Input → tick and Tick → send measure server receipt to first application and application to snapshot preparation. Est. RTT subtracts those two durations from send to first matching arrival. It includes queues, encoding, client processing and simulated delays. Arrival → frame measures actual playback wait for the confirmed change. This excludes display scanout. Each row counts its own samples, so averages can cover different changes. Without metrics, clients send no probes.

Playback starts with a 75 ms target. After three quiet seconds it eases down by 10 ms per second to 60 ms. Repeated late arrivals can add up to 25 ms at a time, with a 150 ms ceiling. Early packets offset previous delays so small, recovered spikes do not keep raising the target. Two gaps at least 100 ms longer than expected within ten seconds mark a connection that keeps stalling. The target then covers the shorter of the two, up to 250 ms, so the next stall passes without freezing the cars. Steering shows later by the same amount. Ten seconds after the last stall it eases back. The pace of playback follows where the server is, not when the newest update happened to arrive, so one late update neither slows the cars nor hurries them. It eases off only when less than 20 ms is left to play. After a stall, playback speeds up briefly on the shared timeline. A backlog beyond 500 ms can still skip ahead.

The server keeps a driver's last controls for 600 ms when no more arrive, so a short stall does not let go of the gas. Releasing a pedal sends its own message, and a closed connection releases everything at once.

**Unstable connection** appears during a race or network practice if two active update gaps reach 100 ms within two seconds, one reaches 180 ms, or playback runs out of updates for 50 ms. It clears after three seconds without another warning trigger. This describes delivery to the game and can include browser delays. It cannot identify a faulty router or server.

During a hold in Lap Race or its network practice, a car moving steadily on the ground can coast visually for up to 40 ms and five game units, easing to a stop. Nearby drivers, abrupt changes, jumps, recoveries and shared-camera Elimination use confirmed poses. The next update blends from the displayed position during ordinary motion. An unseen obstacle can still cause a small correction. The server alone decides collisions, progress and results. **Playback hold** includes all frames without a newer snapshot. **Coasting** counts the subset with brief extrapolation of at least one car.

Once the guest is ready, use **Reset metrics** on each phone before starting. This clears the panel’s counters and arrival-gap percentiles without changing the connection or playback buffer. Keep the game in the foreground, drive the same section for about 30 seconds on Wi-Fi and then on mobile data, and capture the panel from each run. Try a few distinct left and right presses while moving. The metrics freeze when the match ends. Use **Share metrics** on the results screen to send or copy the timings. The game sends no analytics reports.


### Capacity-test logs

Set `RALLY_PERF_LOG=1` on the game service for the test. In Render, add it under the service’s **Environment** settings and save before testing. Filter the service logs for `rally-performance`. Each JSON line covers roughly 10 seconds and includes active rooms and drivers at the end of the window, simulation batch duration, snapshot broadcast gaps, catch-up steps, coalesced intervals, discarded simulation time, WebSocket application payload bytes and backlog, and Node event-loop measurements. A simulation batch covers all rooms stepped during one timer callback. WebSocket byte counts exclude framing and transport overhead. The event-loop delay histogram uses a 10 ms sampling resolution.

Record the test’s start and end times and compare the log windows with Render CPU, memory, and outbound bandwidth. Keep the snapshot rate at 20 Hz for the baseline. Remove `RALLY_PERF_LOG` after testing to stop the periodic summaries.


Active rooms broadcast at 20 Hz. Stationary practice rooms and finished races send a 2 Hz keepalive snapshot and send player, readiness, reset, and race-state changes on the next broadcast. Intentional idle gaps are excluded from the phone’s snapshot-gap and playback-hold metrics. Server snapshot-gap summaries measure active broadcasts, while payload bytes include all sends. Snapshots use a compact wire format and retain full numeric precision.

### Scripted multi-room capacity test

From a checkout with `npm ci` completed, use Node 22.18 or newer. The script opens two WebSocket drivers per room in practice mode and generates steering inputs for active rooms. Idle rooms connect both drivers without sending controls. Start the local server as described above, then run:

```sh
node scripts/load-rooms.mjs --active 1 --idle 2 --seconds 20
```

For an isolated hosted test, pass its base URL with `--url`. Enable `RALLY_PERF_LOG=1` on that service first. Keep snapshot rate and instance size fixed. Run one active room as a reference, then test one active room plus increasing idle counts, then increasing active counts. Use separate 60-second runs at each size. Begin at 1, 5, then 10 rooms and increase only while server timing is near the one-room baseline and backlog/disconnects remain zero. The script stops automatically and closes its sockets. Ctrl+C also stops the run.

The script prints UTC start and end times and separate totals for active and idle clients. Use full server log windows between those times and compare snapshot send p99, catch-up, payload throughput, and socket backlog. Check `movingSamples` to confirm the scripted cars actually moved. The script measures practice-room server capacity. A phone in a separate room can check perceived play quality under the same load.

## Driver settings and audio

**Moving to [www.ledgegp.com](https://www.ledgegp.com/)** — On the old site or device, go to the main menu and choose **Settings → Profile → Transfer a save → Export save**. On the new one choose **Import save**. [Local save instructions](docs/driver-profiles.md#transfer-a-local-save) cover what transfers, lap merging and privacy. Available when using browser profiles.

Open **Settings** from the main menu or the pause menu in solo, or with the sliders button in the lobby or a race. Audio and Profile are separate tabs. Guests can keep playing without an account. Guest audio settings stay in this browser. On Render by default, choose **Save profile** for a profile on this device. Where server accounts are enabled, choose **Register profile** to store a display name, default car, effects selection, song and volumes. Copy the private code before closing the dialog. It is shown once and anyone with it can sign in. There is no email or lost-code recovery. Sign in on a second device through the same settings or from an invite before joining. Sign out on shared devices.

**Save defaults** updates the profile. Name and car apply when entering a new room or launching solo. Room edits take precedence for that session. Audio previews immediately. Select all sounds or hazards only, and move either volume to zero to mute it. Music starts at 40%. Each track has a song of its own, repeated for the whole race. **Match the map** plays it, as set in `mapSongs` in `src/preferences.ts`. Picking a song under Race music uses that one on every track, and plays it straight away so that you can hear it. The main menu, the garage and room lobby, and the race results have music of their own, with a song for the winner alone, which is not on the list. Move Music to zero to turn it all off; nothing is then downloaded. The songs are listed in `src/songs.ts` with the point where each repeats, and played by `src/music.ts`. Their recordings are in `src/assets/music`, made with ElevenLabs for this game and [not licensed for reuse](src/assets/music/NOTICE.md). Sound needs a browser interaction. The first loading screen of a visit ends with **Tap to start**, so that the main menu has its music; coming back to the menu from a race does not ask again. A solo drive waits at **Tap to start** or **Tap to resume** if the browser is holding the sound back, and that tap starts it. In a room, the next tap brings sound back after another app has been in front. Joining voice mutes music and plays effects at 8% of the selected volume until leaving or disconnecting, including while the mic is muted.

### Hosting and privacy

[Configure driver profiles on Render](docs/driver-profiles.md) for browser storage or optional cross-device accounts. Render defaults to browser storage. Development defaults to SQLite in the user's home directory. Drivers can edit or delete their profile in settings. Server profiles expire after 180 days of inactivity. Review the privacy checklist in the guide before public launch.
