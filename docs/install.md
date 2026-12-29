# Install Ledge GP

Open the game menu at https://ledgegp.com/ once the HTTPS release is live. In Chrome on Android use Install app or Add to Home screen. In Safari on iPhone choose Share, Add to Home Screen and enable Open as Web App if offered. Menu labels vary. Keep using ordinary links for invites. Install from the main menu, away from a private room.

This release launches in standalone mode where supported. Keep a connection for startup, assets, AI opponents and playing with friends. No service worker or bulk track download is installed. The app may have separate browser data. Check settings and best laps before clearing any site data.

## Release checks

Run npm test, npm run build and node scripts/check-track-assets.mjs. Inspect the manifest in Chromium on localhost or an approved HTTPS preview. Verify both icons and the root launch URL. On Android and iPhone install, close and relaunch. Check the icon, safe areas, portrait and landscape controls, fresh menu without invite parameters, best-lap drive, solo race, accepting and sharing an invitation and the route back to the menu. Record browser versus installed storage behaviour. Check a new build after relaunch. No App Store account, analytics or paid service required.

The icons reuse the approved source in src/assets/brand/ledge-gp-icon.png. When replacing it, copy the 512px original to public/ledge-512.png and export a 192px square version as public/ledge-192.png. The manifest and icons revalidate on request. Remove the manifest link to stop advertising installation. Keep previous launcher URLs working.
