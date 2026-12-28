# Music in this folder

These recordings were made with ElevenLabs Music for Tabletop Rally (Ledge GP), on a paid Creator plan. They are here only so that the game can be built and played.

**They are not a music library and are not offered for reuse.** Nobody is given permission to use, license, download or include them in anything other than this game. The [ElevenLabs Music Terms](https://elevenlabs.io/music-terms) apply. In particular, those terms allow use in an indie game, which they define by revenue: check them again before the game is sold or grows.

## Replacing or adding a song

1. Cut the recording so that its end runs into its start, or into the point it should repeat from.
2. Match its loudness to the others: about -16 LUFS, or -18 for the garage and lobby.
3. Add half a second of the repeat to the end, so that the join is clean in every browser. Save as AAC (`.m4a`, 160 kbit/s).
4. Put the length and the repeat point in `src/songs.ts`, and record the source in `art/asset-register.csv`. `npm test` checks that the file and the numbers agree.
