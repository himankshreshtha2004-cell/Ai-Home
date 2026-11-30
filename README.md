# Ghar3D — floor plan to 3D walkthrough

Upload a floor plan (printed, CAD screenshot or a hand sketch with sizes), fix it, then walk through the home in 3D. Furnish it, choose floors, walls, doors and windows, check Vastu and see a rough budget in ₹.

## What's in v8 (UI fixes)
- **Undo and Redo on the design screen** (buttons and Ctrl+Z / Ctrl+Shift+Z). Every change is recorded automatically; a slider drag counts as one step
- The item and room editor now lives in the Furnish tab, so it no longer sits on top of Budget, Vastu and the other tabs
- **Works properly on your own site**: Download file, photo and video use a normal browser download outside Claude. Claude-only features (Ask AI, reading plans and sketches, Describe your home) and sign-in features (share codes, sharing, Community) are hidden where they can't work
- Phones and tablets: the 3D view or plan stays on screen and the tools panel sits underneath. Drag or tap its grip to make it smaller or larger
- Everything at the bottom of the 3D view (room bar, room name, selection bar, tips) stacks in one dock, so nothing overlaps; the map and joystick sit just above it
- Simpler 3D toolbar: view modes as one switch, then Undo/Redo, a **Capture** menu (Quick snapshot, HD render, Film a tour) and a **Display** menu (High-quality lighting, Evening light switches)
- Room editor in folding sections (Add to this room, In this room, Floor, Walls, Ceiling). Clicking a floor, wall or ceiling in 3D opens that section. Suggestions and the add list are one list, with suggested items outlined
- One "Design my whole home" (the card on first visit, plus links in Furnish and Styles). "Furnish every room" is now an option in the style picker ("Only add furniture")
- "Build my 3D home" stays visible at the bottom of the plan panel; tips can be closed with ×, and the plan is fitted above them
- Accessibility: visible keyboard focus on the upload box, pop-ups close with Esc or a click outside and give focus back, arrow keys move between tabs, larger touch targets, bigger small text
- Home page: the share code box is behind a "Have a share code?" link

## What's in v5
- False ceilings per room (plain, cove with glow strip, wooden battens, coffered) with downlights
- Auto gap-fixing for broken outer walls and removal of stray text marks; messy plans go to Claude for a clean-up
- Walk mode: tap the floor to walk there (path-finding around furniture), WASD or joystick, smooth movement, room banners
- Minimap in the corner showing where you are; tap it to walk to that spot
- Ideas strip with suggestions for the room you are in
- "Design my whole home" fills every room in one style; change anything afterwards
- Tour video rendered frame by frame to MP4, so it plays smoothly even on slow computers
- Lowers graphics quality automatically if the frame rate drops

## What's in v7
- **HD render** (Capture menu, called Realistic photo before v8): path tracing (real light bounces, soft shadows, sunlight through windows, lens depth of field) of the current view, using three-gpu-pathtracer 0.0.23. It runs for about a minute on a laptop GPU and gets cleaner every second; you can stop it at any time. Best from inside a room
- Live view: wood grain, fabric weave and leather textures; rounder cushions; a warm, lower sun; a gentle film colour grade
- Décor on sofas, beds, coffee tables, dining tables, consoles and TV units (cushions, throws, vases with dried grass, books, bowls), with a Styling on/off switch per item
- New "Warm modern" style (oak herringbone, olive velvet, cognac leather, cream rug) and a calmer Royal style (emerald, walnut, marble)

## What's in v6
- Every furniture item has several designs, chosen from pictures. Examples: sofa (modern, Chesterfield, recliner, wooden, diwan, sofa-cum-bed, cloud), bed (panel, cushioned, storage, four-poster, platform, carved, metal, bunk), plus chairs, tables, TV units, wardrobes, kitchens, fridges and bathroom fittings
- Size sliders (metres and feet) on sofas, beds, tables, wardrobes, kitchens, shelves and more
- New items: bedside table, console table, crockery unit, wall art and mirrors
- Windows: 10 types (sliding 2/3 track, casement, French, full glass wall, fixed, bay with seat, louvered, ventilator, jaali screen) with width, height and sill sliders, size presets, glass type, 6 grills, mosquito net, and curtains or blinds
- Doors: 11 types, including bi-fold, barn, pocket and main door with a safety jaali door, with width/height sliders and hinge side and swing direction
- Dragging always looks around, even with something selected. To move an item, press and hold it, or tap Move

## Files
- `index.html` — the page and styles
- `js/app.js` — screens, plan editor, design tools, AI designer, saving and sharing
- `js/detect.js` — wall, door and window detection from a plan image
- `js/geom.js` — rooms, sketch-to-walls, budget, Vastu
- `js/scene.js` — 3D house, furniture, doors, windows, textures, realistic photo (three.js 0.170, three-mesh-bvh 0.8.3 and three-gpu-pathtracer 0.0.23 from jsDelivr)
- `sample-plan.jpg` — sample 2BHK plan

## Run locally
Any static server, for example:
```
npx serve .
```
Then open http://localhost:3000. (Opening index.html directly as a file will not work, because it uses JavaScript modules.)

## Deploy on Vercel
Import the repo, Framework preset: **Other**, no build command, output directory: `.` (root).

## What works where
| Feature | Inside Claude (artifact) | On your own site (Vercel / Netlify) |
|---|---|---|
| Upload plan, wall detection, fix editor | Yes | Yes |
| 3D, walk, furnish, styles, finishes, budget, Vastu, tour video | Yes | Yes |
| Save homes | Claude account | This browser only (localStorage) + Download / Open file |
| Download photo, tour video, home file | Yes | Yes (normal browser download) |
| Claude reads plans, hand sketches, describe-your-home, Ask AI | Yes | Hidden — needs an AI API on a server |
| Community homes, share codes, comments | Yes | Hidden — needs a database (e.g. Supabase) |

To make the AI features work on your own site, add a small server function (for example a Vercel API route) that calls the Claude API with your API key, and point the `caps.sample` calls in `js/app.js` to it. Never put an API key in the front-end code. The page shows AI features when `caps.sample` exists and sharing features when `caps.db` exists (see `boot()`); elements marked `data-needs="ai"` or `data-needs="db"` in `index.html` follow that automatically.
