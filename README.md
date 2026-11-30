# Ghar3D — floor plan to 3D walkthrough

Upload a floor plan (printed, CAD screenshot or a hand sketch with sizes), fix it, then walk through the home in 3D. Furnish it, choose floors, walls, doors and windows, check Vastu and see a rough budget in ₹.

## Files
- `index.html` — the page and styles
- `js/app.js` — screens, plan editor, design tools, AI designer, saving and sharing
- `js/detect.js` — wall, door and window detection from a plan image
- `js/geom.js` — rooms, sketch-to-walls, budget, Vastu
- `js/scene.js` — 3D house, furniture, doors, windows, textures (three.js 0.170 from jsDelivr)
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
| Claude reads plans, hand sketches, describe-your-home, Ask AI | Yes | No — needs an AI API on a server |
| Community homes, share codes, comments | Yes | No — needs a database (e.g. Supabase) |

To make the AI features work on your own site, add a small server function (for example a Vercel API route) that calls the Claude API with your API key, and point the `caps.sample` calls in `js/app.js` to it. Never put an API key in the front-end code.
