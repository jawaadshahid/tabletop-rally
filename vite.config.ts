import { LoftRoom } from './server/loft-room.ts'
import { profiles } from './server/profiles.ts'
import { defineConfig } from 'vite'
import { attachRooms } from './server/rooms.ts'

export default defineConfig({
  base: './',
  build: { rollupOptions: { input: { game: 'index.html', garageShed: 'garage-shed.html', mowerChase: 'mower-chase.html', longGrass: 'long-grass.html', campaign: 'campaign.html' } } },
  plugins: [{
    name: 'tabletop-rally-rooms',
    configureServer(server) {
      const api = profiles()
      server.middlewares.use(api)
      server.httpServer?.once('close', api.close)
      if (server.httpServer) {
        attachRooms(server.httpServer, practice => new LoftRoom(practice))
      }
    },
    configurePreviewServer(server) {
      const api = profiles()
      server.middlewares.use(api)
      server.httpServer?.once('close', api.close)
      attachRooms(server.httpServer)
    },
  }],
})
