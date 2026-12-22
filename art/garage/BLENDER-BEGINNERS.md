# Refining the Garage Shed props in Blender: a beginner's walkthrough

This takes you from opening Blender to seeing your change in the game. Every prop
in the shed (the mower, the bike, the paint tins…) lives in **`art/garage/props.blend`**.
You only ever edit that file to refine props. The rest is generated for you.

Blender 4.2 is installed at `/Applications/Blender.app`.

---

## 1. One-time setup (2 minutes)

1. Open Blender.
2. **Blender → Settings** (or **Edit → Preferences**). In **Input**:
   - Tick **Emulate 3 Button Mouse** if you use a trackpad or a mouse without a
     middle button. Then **Option + drag** orbits the view.
3. In the same window, under **Save & Load**, check that **Save Versions** is 1 or
   more. Blender then keeps a `props.blend1` backup each time you save.
4. Close the Preferences window. Blender saves them on its own.

## 2. Open the props file

**File → Open…**, go to `Documents/GitHub/tabletop-rally/art/garage/` and open
**`props.blend`**. The props stand in a long row along one line.

### Looking around

| To… | Trackpad | Mouse |
| --- | --- | --- |
| Orbit | two-finger drag (or Option + drag) | middle-button drag |
| Pan | Shift + two-finger drag | Shift + middle drag |
| Zoom | pinch, or Ctrl + two-finger drag | scroll wheel |

There are easier options too:
- **Drag the coloured axis ball** at the top right of the 3D view to orbit.
- **Click its X, Y or Z** to look straight along that axis.
- **View → Frame Selected** zooms onto whatever you have selected. Use it constantly.
- **View → Frame All** shows everything.

### See the real colours

Press **Z** with the mouse over the 3D view and pick **Material Preview**. You
can also click the third sphere icon at the top right of the 3D view.

## 3. Find a prop and isolate it

The **Outliner** (top right panel) lists everything. Each prop is a collection
called `Prop.Something`.

1. Click the **▸** next to `Prop.OilDrum` to open it, then click the object `OilDrum`.
2. **View → Frame Selected**.
3. To hide everything else while you work: **View → Local View → Toggle Local View**.
   Do the same again to come back.

To select several parts, **Shift + click** them in the Outliner or the 3D view.
To select a whole prop, right-click its collection in the Outliner and choose
**Select Objects**.

## 4. The few keys you need

Keep the mouse over the 3D view when you press these.

| Key | Does |
| --- | --- |
| **G** | grab (move). Then **X**, **Y** or **Z** to lock to an axis, type a number (e.g. `0.02`) for an exact distance, **Enter** to confirm, **Esc** or right-click to cancel |
| **R** | rotate (same extras: **R Z 90 Enter** turns 90° around Z) |
| **S** | scale (**S 1.2 Enter** makes it 20% bigger) |
| **Shift + D** | duplicate, then move it |
| **X** | delete what is selected |
| **Cmd + Z** | undo. Use it freely |
| **Tab** | switch between **Object Mode** (whole objects) and **Edit Mode** (points, edges, faces) |
| **N** | side panel with exact location, rotation and size |

In **Edit Mode**:
- The three small icons at the top left of the 3D view switch between selecting
  **vertices**, **edges** and **faces**. The keys 1, 2 and 3 do the same.
- **A** selects all.
- **E** extrudes (pulls out new geometry).
- **I** insets a face.
- **Ctrl + B** bevels the selected edges.

Size reference: everything is real size, in metres. The toy car is about 7 cm long.

## 5. Make it look better

### Round off hard edges (the biggest improvement for the least effort)

1. Select the object in Object Mode.
2. In the **Properties** panel (bottom right), click the blue **wrench** tab.
3. **Add Modifier → Generate → Bevel**.
4. Set **Amount** to about `0.005` (5 mm) and **Segments** to `2` or `3`.

The game applies modifiers when it exports, so you don't need to click Apply.
Other useful ones:
- **Subdivision Surface:** smooths and rounds.
- **Solidify:** gives a thin shell thickness.
- **Array:** repeats a part, e.g. ribs or slats.

### Change a colour or how shiny it is

1. Select the object and click the red **sphere** tab (Material) in Properties.
2. Change **Base Color**, **Roughness** (0 = mirror, 1 = matt) or **Metallic**.

⚠️ Materials are shared. "Brushed steel", for example, is used by many props. To
change just one object, click the **number** next to the material's name (or the
**New Material** icon next to it) to give it its own copy first.

**Textures** are applied for you when you export, so moved or new pieces get the
right texture. The `tile` custom property on a material sets how big the texture
repeats, in metres. You'll find it under the Material tab → **Custom Properties**.

### Add a new part

1. **Add → Mesh → Cube** (or Cylinder…). It appears at the 3D cursor.
2. Move, scale and shape it.
3. In the Outliner, drag it into the prop's collection (e.g. `Prop.OilDrum`).
   Anything in that collection goes into the game.
4. For the mower, which has an empty that holds it together: select your part, then
   Shift + click `Mower.root` (or `Mower.body`), and press **Ctrl + P → Object** so it
   follows the mower.

## 6. Save, export, look at it in the game

1. **Cmd + S** to save `props.blend`.
2. Export. In the app's terminal, or the macOS Terminal:
   ```bash
   cd ~/Documents/GitHub/tabletop-rally && /Applications/Blender.app/Contents/MacOS/Blender -b art/garage/garage-shed.blend -P art/garage/export_garage.py -- --quick
   ```
   That takes about 40 seconds. Leave out `-- --quick` for the full-quality lighting
   bake (about 3 minutes) once you're happy.
3. With `npm run dev` running, open **http://localhost:5173/garage-shed.html**. It
   reloads by itself when the export finishes.

Want a quick still instead of the game? The export also writes
`art/garage/renders/overview.png`, a Cycles render of the whole shed.

## 7. The rules that keep the game working

- **Don't move a whole prop** in props.blend. Its spot decides where it stands in the
  shed. Reshape it in place. (To move props around the shed, see the layout notes in
  the main README.)
- **Drive-on props** are part of the course: the Mower (its blade), the Scooter, the
  ScooterCrate, the Drawer and the ShortcutTyre. The car drives on invisible faces in
  the other file, so keep the faces it drives on at the same height and size. Dress
  everything else freely.
- **The camera looks down from the front-right corner.** Tall additions on that side
  of a prop can hide the track.
- **Faces pointing straight down are dropped.** The camera never sees them, so don't
  spend time on undersides.
- Keep an eye on detail: the whole shed has to load on phones. A prop with 5–15
  thousand triangles is plenty. The **Statistics** overlay shows the count (the
  Overlays dropdown at the top of the 3D view → Statistics).

## 8. A first exercise (10 minutes)

1. Open `props.blend` and find `Prop.OilDrum`. Select `OilDrum`, then
   **View → Frame Selected** and **View → Local View**.
2. Add a **Bevel** modifier, Amount `0.008`, Segments `3`.
3. Select one of the `OilDrum.rib` objects and give it a Bevel too.
4. In the Material tab, give the drum its own copy of the material (click the number
   next to "Oil drum blue") and make it a rusty orange: Base Color about
   `#8A3B12`, Roughness `0.7`.
5. Add a lid. With `OilDrum` selected, press **Shift + S → Cursor to Selected**, so new
   things appear at the drum (in its middle). Then **Add → Mesh → Cylinder**, and press
   **S 0.28 Enter**, **S Z 0.01 Enter** and **G Z 0.445 Enter** to sit it on top. Drag it
   into `Prop.OilDrum` in the Outliner.
6. Leave Local View, **Cmd + S**, run the quick export, and look at the drum in the game.

If something goes wrong: **Cmd + Z**. If it goes really wrong, close without
saving, or rename `props.blend1` (the backup) to `props.blend`. Git also has the
last committed version.
