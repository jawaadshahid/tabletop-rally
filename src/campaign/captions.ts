// The words under each panel of the comic (strips.ts, more-strips.ts), in order: a short line or two, as somebody would tell it. When each
// strip is told is in beats.ts.
//
// The story they keep to. A year ago, in the final in the Garden, the mower came early. Nine was about to win, and saw the smallest car
// stalled in its way: you. Nine turned back and pushed you clear, and jammed the blade. You know that from the start, and have said so; but you are
// the littlest on the shelf, with no number on your door, and Ace has the trophy and says that Nine sank in the pond. So nobody believes you, and
// every rival who joins you says what has changed their mind. What you do not know is why Ace lies, and what he saw. The Games Room's television
// shows it, and nothing says it before then: he was right behind, saw you both, and drove past to the line. Ace was scared, and has been ashamed since:
// as far as the Games Room he hides it, from the Kitchen on he wants to put it right alone, and in the Garden he has to choose.
import type { StripId } from './strips.ts'
import type { WonRoom } from './won-scene.ts'

export const captions: Record<StripId, string[]> = {
  prologue: [
    'This is Nine’s place on the shelf. It has been empty for a year.',
    'Ace has the trophy now. Ace says Nine crashed in last summer’s final, and sank in the pond.',
    'But you were there, and that isn’t what happened.',
  ],
  opening: [
    'Nine never crossed the line. Ace took the trophy, and told everyone that Nine had sunk in the pond.',
    'You know that it isn’t true. Nine came back for you. But nobody believes the littlest car, with no number on its door.',
    'They searched the pond for weeks. Then, this morning, Nine’s wing mirror turned up in the wild patch. Proof, at last.',
    'The wild patch is left long for the bees, and only cut once a year. That’s today, at four o’clock.',
    'The one way down is through the house, room by room. Find help as you go: no small car can tow Nine out alone.',
  ],

  'bedroom/open': ['You’re going back for Nine. “Nine’s gone,” says Ace. “I looked.” Nobody else will come, except Pip.', 'Under the bed is Button, lost there for years. Nobody ever came looking. Button will race you to the door.'],
  'bedroom/race': ['You’re on your way. So Ace lets the snake out of its tank: anything to keep you from the garden.'],
  'bedroom/task': ['The snake is safely home. But the way out goes over the bed, and there’s somebody in it.'],
  'bedroom/boss': ['Ace turns the phone’s alarm right up.', 'If that wakes the giant, it is over. Whoever they pick up goes back in the toy box.'],
  'bedroom/end': ['“Nobody ever came back for me,” says Button. “I want yours to be true.” Button is with you. Next door, something giggles.'],

  'nursery/open': ['Wobble won’t let you by. Nobody gets past the baby.', 'But Wobble still remembers Nine. “Be as quick as that, and I’ll show you the way.”'],
  'nursery/race': ['All that noise has set off the bubble machine. “Pop them,” says Wobble, “before they wake the baby!”'],
  'nursery/task': ['Not a bubble left, and not a sound. You could tiptoe right past.'],
  'nursery/boss': ['But Ace has found an air horn.', 'The baby is awake. The baby wants a car.'],
  'nursery/end': ['“Ace woke the baby to stop you,” says Wobble. “What’s he afraid of?” Wobble is coming too. Next door, a tap is running.'],

  'bathroom/open': ['Socks watched the final from this windowsill. “Keep up with me,” says Socks, “and I’ll tell you what I saw.”'],
  'bathroom/race': ['Ace can’t have that. He lets the basin run over, to keep you apart. But Socks knows a dry way round.'],
  'bathroom/task': ['“You’re right,” says Socks. “Nine never went near the pond. Nine was pushing you. I saw it, and nobody ever asked me.”'],
  'bathroom/boss': ['Ace has been listening. At “I saw it”, he flinches.', 'Then he turns the shower on full.', 'Go. Go!'],
  'bathroom/end': ['Socks is in. At last, somebody else who saw. Ace’s wet tracks lead to the Study.'],

  'desk/open': ['Somebody took a photo of the final, and it’s here on the printer. Everyone would have to believe that.', 'Scuff shows you the way. But Ace has seen it too, and it’s a race to get there.'],
  'desk/race': ['Ace didn’t stop at the line. He has torn the photo up, and it’s going in the shredder. Scuff can’t look.'],
  'desk/task': ['Scuff finds the tape. Bit by bit, it’s a photo again: Nine, a few steps from winning.', 'And there you are, with Nine pushing you clear. But there’s a shadow at the torn edge. There was another car.', 'It would show who. But the desk fan is on, and the window is open. The torn corner has blown out into the garden.'],
  'desk/boss': ['You have the photo. So Ace wakes the cat.', 'It likes yarn. It likes small cars more.'],
  'desk/end': ['“It’s true, then,” says Scuff, and comes too. The photo proves it: Nine saved you. Only that corner is missing.', 'Under the window, Ace gets to it first. He can’t look at it. He can’t throw it away, either.'],

  'games/open': ['Domino guards the Games Room, and won’t say why. To get in, you’ll have to race.', '“That television is for games. Don’t ask what else is on it.”'],
  'games/race': ['You’re in. But Domino won’t let you near it. “Beat me at my own games, and I’ll tell you why.”'],
  'games/task': ['“There’s a video of the final,” says Domino. “I watched it once. I couldn’t watch it again.”'],
  'games/boss': ['Ace can’t let you see it. He has put you on the pool table, and somebody’s found a cue.', 'The white ball is after you. Make it hit the others instead.'],
  'games/end': ['The last ball bounces off the table and on to the remote, and the television comes on.', 'It’s last summer’s final. There you are, stalled, and there’s Nine, pushing you out of the mower’s way.', 'Then a gold car comes by. It’s Ace. He saw you both, and he didn’t even slow down.', 'Now everybody in the room has seen it. “You were right, and I never said so,” says Domino, and comes too.'],

  'living/open': ['Teacup has kept the poster up all year, and hasn’t raced since. Domino tells Teacup about the tape. “One race. For Nine.”', 'The family misses Nine too. Every day, somebody still looks out at the long grass.'],
  'living/race': ['“They played the piano whenever Nine won,” says Teacup. “It’s been quiet for a year. Go on.”'],
  'living/task': ['The children hear it, and come running. Nobody has played in here since Nine went.'],
  'living/boss': ['This one isn’t Ace. The children throw a cushion off the sofa, and shout it.', 'The floor is lava! Ace is caught out there too. For once, you’re both in the same trouble.'],
  'living/end': ['Teacup is with you. Ace made it too. He knows what you’ve seen. Neither of you says a word. One o’clock: three hours left.'],

  'kitchen/open': ['There, on the fridge. That’s who Nine belongs to.', '“You left Nine there,” you tell Ace. He won’t answer. “Race it off, you two,” says Crumbs.'],
  'kitchen/race': ['Still not a word. “Nobody talks on an empty stomach,” says Crumbs. “Fetch us an egg.”'],
  'kitchen/task': ['It works. “You left Nine there,” you say again. Ace takes a long time to answer. “I was scared.”'],
  'kitchen/boss': ['Now he wants to put it right by himself, before he has to face anyone. So he switches everything on, to keep you busy.', 'It’s going to be a busy lunch.'],
  'kitchen/end': ['Crumbs heard him say it, and is with you. Ace is well ahead. Outside, a toolbox is on its way to the garage.'],

  'garage/open': ['Last year the mower stopped dead in the wild patch. Nobody knew why. It’s being mended, and Ace has stopped to stare at it.', 'Dusty knows. Nine’s spoiler was in the blade: Nine stopped the mower. “So it’s true. Now show me how quick you are.”'],
  'garage/race': ['“Quick enough,” says Dusty. “But that grass is deep. To tow Nine out of it, you’ll have to be strong.”'],
  'garage/task': ['Strong enough, too. Dusty finds you a rope. And Ace has seen it.'],
  'garage/boss': ['Ace still wants to get there first, and alone. He leaves you something to keep you busy.', 'It’s a vacuum cleaner. It’s bigger than you.'],
  'garage/end': ['When the dust settles, Dusty is with you. But Ace has gone, and so has the mower. Three o’clock: one hour left.'],

  'garden/open': ['It was Sprout who found the mirror, and only Sprout knows the path in. “I’ll show it to a car that can keep up with me.”', 'Ace has been here a while. He keeps looking at the long grass, and he can’t make himself go in.'],
  'garden/race': ['There’s the path. But the wild patch belongs to the bees. “Give them honey,” says Sprout, “and keep moving.”'],
  'garden/task': ['The bees are busy, and the way in is clear. The crew takes its places: the sprinkler, the pots, the gravel.'],
  'garden/boss': ['Four o’clock. You know that sound.', 'And Ace has gone in first, to get Nine out alone. He’s a year late.'],
  'garden/found': ['There you are.', 'Hold on, Nine. This time I’ve got you.'],
  'garden/end': ['Everyone is out. Even Ace.', '“I drove past you both,” says Ace. “Then I said that Nine had sunk. I lied.”', 'And he gives back the corner of the photo. It’s him, driving past. He had kept it all this time.'],
  // The finale the other way: nobody turned back for Ace but Button.
  'garden/left': ['Nine is out. So are you.', '“Somebody came back for me, once,” says Button, and brings Ace out of the long grass.'],
  'ending/left': ['Nobody saw Ace leave these: the trophy, and the last corner of the photo, with himself on it.', 'And that door isn’t blank any more.', 'Somebody has been waiting a year for this.', 'There’s a new rule in the house. And there’s a gap in the row.'],
  ending: ['The trophy goes back to Nine. Nine says it’s yours.', 'And that door isn’t blank any more.', 'Somebody has been waiting a year for this.', 'There’s a new rule in the house.'],
  loft: ['And that would be the end. But something is moving in the loft…'],

  'supermarket/open': ['One open bag, and one short trip. Trundle knows every aisle, and doesn’t hang about.'],
  'supermarket/race': ['There’s a list in the bag. “Since you’re here,” says Trundle, “you can carry something.”'],
  'supermarket/task': ['That’s the shopping done. Now it’s only across the car park, and home.'],
  'supermarket/boss': ['Nobody is pushing that trolley.'],
  'supermarket/end': ['Back before anyone noticed you had gone.'],

  'beach/open': ['Nine scraps, one ticket, and everybody’s going on holiday. Sandy is there already, and wants a race.'],
  'beach/open/left': ['Nine scraps, one ticket. Ace has come too, on his own. Sandy is there already, and wants a race.'],
  'beach/race': ['Sandy has laid a trail of shells, all the way round the beach. “The best one is at the end.”'],
  'beach/task': ['And there it is. Nine wants to take it home. Behind you, the sea has gone very quiet.'],
  'beach/boss': ['That’s a very long way out for the sea to go.'],
  'beach/end': ['Nobody left behind.'],
  'beach/end/left': ['There’s room in the row for one more.'],
}

/** The few words over each scene that follows a boss (won-scene.ts), and those of the strip after it for whoever has seen it: shorter, for
 *  the scene has told the rest. */
export const sceneWords: Record<WonRoom, string> = { games: 'Last summer’s final.', garage: 'Ace has gone. So has the mower.' }
export const afterScene: Record<WonRoom, string[]> = {
  games: ['Ace was right there. He saw you both, and he didn’t even slow down.', 'Now everybody in the room has seen it. “You were right, and I never said so,” says Domino, and comes too.'],
  garage: ['Dusty is with you. Three o’clock: one hour left.'],
}
