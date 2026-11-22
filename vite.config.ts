import { defineConfig } from 'vite'
import { attachRooms } from './server/rooms.ts'

export default defineConfig({
  base: './',
  plugins: [{
    name: 'tabletop-rally-rooms',
    configureServer(server) {
      if (server.httpServer) attachRooms(server.httpServer)
    },
    configurePreviewServer(server) {
      attachRooms(server.httpServer)
    },
  }],
})
