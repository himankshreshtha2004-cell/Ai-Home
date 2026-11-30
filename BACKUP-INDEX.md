# Himank Shreshtha — UI and games backup (30 Nov 2026)

This backup has the latest source of every UI and game made in this project. To restore, unzip all three parts into the same folder:

- **Part 1, code and images:** every project's code, images, fonts and documents, with no videos.
- **Part 2, videos A:** the videos for 02-film-with-himank.
- **Part 3, videos B:** the videos for every other project.

The parts don't overlap: each video goes back into its own project folder when you unzip.

Not included, because they are rebuilt automatically: `node_modules` (run `npm install`), test screenshots and QA folders.

| Folder | What it is | Live site / artifact | How to run |
|---|---|---|---|
| 01-ghar3d | Ghar3D: floor plan → 3D walkthrough, furniture designs, windows and doors, realistic photo | Claude artifact "Ghar3D — plan to walkthrough" | Static site: any server (`npx serve .`) |
| 02-film-with-himank | Film with Himank, a streaming-style AI film portfolio | filmwithhimank | `npm install` then `npm run dev` / `npm run build` |
| 03-more-than-one-thing-portfolio | Personal portfolio "More than one thing". It has the UI/UX, films, games, electronics (Electronics Archive content) and experience rooms | himankportfolio | `npm install` then `npm run build` |
| 04-folio-uiux-portfolio | Folio, the UI/UX portfolio with five interactive experiences | folio | Static site |
| 05-scenecraft | SceneCraft, an AI film pre-production studio | scenecraft-hs | `npm install` then `npm run build` (vercel.json and api/ included) |
| 06-pocket-universe | Pocket Universe, a 3D world-builder game | pocket-universe | `npm install` then `npm run build` (cloud-setup.sql for saving) |
| 07-the-impossible-path | The Impossible Path, an isometric puzzle game with 50 levels | (in the games pages) | `cd app` then `npm install` then `npm run build` |
| 08-the-curator | The Curator, a 3D museum puzzle game, Gallery 01 (cancelled, kept for reference) | curator-gallery | `cd app` then `npm install` then `npm run build`; Blender files in blender/ |
| 09-games-library | Games store / library page for the three games | game-store-ui | `npm install` then `npm run build` |
| 10-mindspace | Mindspace, spatial mind-mapping | mindspacehimank | `npm install` then `npm run build` |
| 11-krishi-dharohar-kiosk | Krishi Dharohar museum kiosk prototype | krishi-dharohar-kiosk | Static site |
| 12-anatomix | ANATOMIX: A Universe Within You | (possibly endlessuniverse) | `npm install` then `npm run build` (dist/ is a single HTML file) |
| 13-interactive-cs-direkt-studio | Interactive studio and technical-intern site for C S Direkt work | interactive-cs-direkt-himank | Static site |
| 14-beyond-work-games | Beyond Work: Play to Unlock, and Polaroid Table | Claude artifacts | Open index.html |
| 15-film-with-himank-orbit-v1 | First Film with Himank: films in glass cards orbiting the photo | (older version) | Static site |

**Not matched for sure:** "electronichimank-wsgf" is the Electronics Archive. Its content is in folder 03, under public/electronics and src/electronics, and the standalone version is the Claude artifact "Himank Shreshtha — Electronics Archive". "endlessuniverse-kmg9" could not be matched with certainty; it is most likely ANATOMIX (12) or an early Pocket Universe (06).

The films' original long versions are also in the earlier FILM-*.zip / ONE-*.zip files.
