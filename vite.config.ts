import { profiles } from './server/profiles.ts'
import { defineConfig } from 'vite'
import { attachRooms } from './server/rooms.ts'
import { attachDeskDropPlaytest } from './server/desk-drop-playtest.ts'

export default defineConfig({
  base: './',
  build: { rollupOptions: { input: { game: 'index.html', deskDropLab: 'desk-drop-lab.html', deskDropSolo: 'desk-drop-solo.html', garageShed: 'garage-shed.html' } } },
  plugins: [{
    name: 'tabletop-rally-rooms',
    configureServer(server) {
      server.middlewares.use(profiles())
      if (server.httpServer) {
        attachRooms(server.httpServer)
        server.httpServer.once('close', attachDeskDropPlaytest(server.httpServer))
      }
    },
    configurePreviewServer(server) {
      server.middlewares.use(profiles())
      attachRooms(server.httpServer)
      server.httpServer.once('close', attachDeskDropPlaytest(server.httpServer))
    },
  }],
})
