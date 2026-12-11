# Oholio Slides

**Present with purpose.** A desktop presentation app for the Mac and Windows, in the Oholio family: PowerPoint- and Canva-style slides, animations, PowerPoint import and export, and a phone remote like Oholio Present's. Made by [MJ Designs](https://mjdesigns.media).

**Download:** https://mjdesigns-dev.github.io/oholio-slides/

## Install it

On the download page, click **Download for Mac** (Apple silicon Macs, macOS 12 or later) or **Download for Windows** (Windows 10 and 11).

- **Mac:** open **Oholio-Slides-Mac.dmg** from Downloads and drag **Oholio Slides** onto **Applications**. Open it from Applications. The first time, your Mac says it can't verify the app: click **Done**, then go to **System Settings › Privacy & Security**, scroll down, click **Open Anyway** and enter your Mac password. After that it opens normally.
- **Windows:** open **Oholio-Slides-Setup.exe** from Downloads. If a blue box says **Windows protected your PC**, click **More info**, then **Run anyway**. It installs and opens by itself.

## Updates

Every time it opens, Oholio Slides asks GitHub for a newer version. When there is one, a notice appears at the bottom right with what's new: **Update now** downloads it, checks it matches the release exactly, swaps it in and reopens the app (your work is saved first). **Later** hides it until the next launch. **Settings › Updates** and **Oholio Slides › Check for Updates…** in the menu bar do the same.

The one-click update on the Mac works when the app is in your Applications folder. On Windows, **Update now** downloads the new installer and runs it quietly.

## Putting out a new version

1. Change `"version"` in `package.json` (for example to `0.2.0`).
2. Write what changed in `RELEASE_NOTES.md`, one line per change starting with `- `. The first four lines show in the app's update notice.
3. Commit and push to `main`. Because `package.json` changed, the **Build and release** action builds the Mac and Windows apps on GitHub (about 10 to 15 minutes) and publishes the new version on the Releases page.
4. The download page always links the newest release, and installed copies see it the next time they open.

## Photos (Unsplash)

The first time you click **Photos**, it asks for a free Unsplash key. **Use my key from Oholio Design** copies the key you already saved in Oholio Design. Otherwise make one at unsplash.com/oauth/applications (New Application, name it Oholio Slides, copy the **Access Key**) and paste it in. The key is kept on your computer only (`keys.json` in the app's settings folder).

## Where presentations are kept

**Two places at once.** Starting a new presentation (or using a template, or opening a PowerPoint file) asks where to save it. That file is the presentation's own copy, in the folder you chose (Documents › Church Slides, say). Oholio Slides keeps its own copy too, so every presentation always shows on the dashboard. Every save writes both, renaming renames both, and deleting moves both to the Trash. Double-clicking the copy in your folder opens the same presentation. If the copy in your folder was changed on another computer, the newer one is used. For older presentations, or to change the folder: ☰ › **Also save to a folder…** / **Save to a different folder…**.

**Save As** (☰ › Save As…, File › Save As…, or ⇧⌘S) saves the presentation as it is now as a new file in a folder you pick (and in Oholio Slides), and you keep working on the new one; the original stays as it was last saved.

**Renaming in Finder.** Rename either copy in Finder and the app takes the new name within a second: the dashboard, the title in the editor, and the other copy's file name all follow. **Moving in Finder.** Move a presentation's file to any folder and the app follows it: macOS keeps track of a moved file on the same disk, and the app asks it where the file went whenever it goes missing (right away while the app is open, otherwise the next time it opens). From then on it saves there. The folder copy is rewritten in place on each save, so Finder keeps tracking it (and keeps its tags and preview). If the file was moved to the Trash, the app stops saving a copy there. If it can't be found (moved to another disk, say), the app doesn't make a new one: the title says the folder copy wasn't found, and double-clicking the file wherever it is now connects it again. Each file also carries its presentation's id inside, which is how a copy on another disk finds its way back.

**Previews in Finder.** After each save, the app sets a picture of the first slide (with the Oholio Slides icon in the corner) as the file's icon, on both copies. Presentations from earlier versions get theirs a few seconds after the app opens. Files that haven't been through the app on this Mac show the Oholio Slides document icon.

**The app's own folder:**

In one folder, **iCloud Drive › Oholio Slides** when iCloud Drive is on (otherwise **Documents › Oholio Slides**):

- `Oholio Slides/*.os`: your presentations, one file each. A `.os` file is a zip with `presentation.json` and the pictures and videos it uses (`media/`). Versions before 0.7 used `.oslides`; those files are renamed to `.os` the first time 0.7 opens (nothing inside them changes), and `.oslides` files from elsewhere still open.
- `Oholio Slides/Templates/*.os`: your templates.
- `Oholio Slides/Uploads/`: pictures and videos you've uploaded, shown under **Uploads**.
- `Oholio Slides/App Data/`: the library list, the uploads list and thumbnails. Leave this folder as it is.

**Settings › Where presentations are kept** moves them to iCloud Drive, Documents or any folder you choose. Opening a `.os` file from Finder adds it to your list where it is. Opening a PowerPoint file makes a new Oholio Slides presentation from it and leaves the `.pptx` untouched.

## What it does

- **Dashboard:** welcome, new presentations in Widescreen 16:9, Standard 4:3, Square, Portrait, Story or a custom size, open PowerPoint, your presentations with thumbnails, search and sort. Left menu: + (new presentation), Dashboard, Templates, Phone remote, Light and dark, Settings.
- **Templates:** in the editor, ☰ › **Save as template…** keeps the presentation as it is as a template. Under **Templates**, **Use** starts a new presentation from one (the template stays as it is) and **Edit** opens the template itself. Templates are kept in `Oholio Slides/Templates`.
- **Selecting several:** hover a presentation (or template) and tick the box at its top left; while some are ticked, clicking a card ticks it too and Shift-click ticks a run. The bar at the bottom: Select all, Duplicate, Rename (one name box each), Save as templates, Delete. Esc clears.
- **Editor:** top left, the ☰ menu (New slide, presentations, open, save, also save to a folder, export, phone remote, settings), the **Auto-save** switch and a save button, and under them a back arrow to the dashboard and the title. When auto-save is off, the title says *Not saved* and ⌘S saves; leaving or closing asks first. Slide list with Add Slide and a + at the end (layouts: Title, Title and text, Section, Two columns, Picture and text, Quote or verse, Big number, Blank), drag to reorder, hide slides. New presentations start with white slides in light mode and dark slides in dark mode. A pill menu at the top middle of the board holds everything: insert Text, **Photos** (free photos from Unsplash), Shapes and lines, **Icons** (the same free library as Oholio Design), Charts, Tables and **Uploads** (laid out like Photos: search at the top, every picture and video you've added underneath, kept in `Oholio Slides/Uploads` for all your presentations; tick pictures to delete several, × deletes one, no question asked; ⌘V pastes a copied picture or a file copied in Finder and keeps it in Uploads), then Design, Animate, Transition and Layers, which switch the panel on the right. Move, resize, rotate, snap to the slide and other things, align, layers, lock, copy and paste, undo. Speaker notes under the slide.
- **Design panel** (right): fonts (Oholio fonts plus every font on your computer), weights, sizes, colors, bold/italic/underline on selected words, alignment, lists, spacing, text shadow, outline and glow, text box backgrounds; shape fill, gradients, borders, corners; picture move & crop, zoom, frames (circle, arch, hexagon and more), borders and adjustments; slide backgrounds (color, gradient, picture with darken and blur), and links on text and shapes.
- **Animate:** entrance, emphasis and exit effects for anything on a slide. Each effect button acts out its effect when you hover over it, and the slide shows it too. Starts: When the slide appears (plays by itself; the default for entrances), On click, With previous or After previous; how long it lasts (0.1 to 10 seconds), a wait before it starts, direction, a reorderable order list, and previews.
- **Transitions:** Fade, Fade through black, Push, Wipe, Cover, Uncover, Zoom, Flip and Blur, plus moving on automatically after a time and looping (for announcement loops).
- **Present:** the **Present** button at the top right. With a second screen, the slides go full screen there and the presenter view (current and next slide, notes, timer, clock, slide strip) shows on your screen. Keyboard: → Space click for next, ← for back, B / W for black or white, a number then Enter to jump, Esc to end. Moving the mouse shows a small bar at the bottom left (back, next, black, white, End). The show uses real full screen, so on the Mac the window buttons appear when the pointer touches the top of the screen.
- **Phone remote:** Settings › Phone remote, the phone button in the presenter view, or the phone button in the show's bar (move the mouse during a show). During a show it switches itself on, so the QR code is ready to scan; type the 4-digit code once. Next, back, jump to any slide, black screen, end, your notes and a timer, and Start from the phone.
- **Export:** PowerPoint (`.pptx`, with notes, transitions and entrance/exit animations), PDF, PNG and JPG (all slides, one slide or a range; pictures at 1× or 2×).
- **Open PowerPoint:** `.pptx` files with their layouts and masters, text and bullets, shapes (including custom shapes), pictures, videos, tables, charts, SmartArt drawings, backgrounds, speaker notes, transitions and animations.

## Run it from the code (for testing)

```bash
npm install      # first time only
npm start        # opens Oholio Slides from this folder
```

The editor is plain JavaScript with no build step: edit a file in `src/`, then choose View › Reload in the window.

## How it's built

| Piece | Where |
| --- | --- |
| App shell, menus, files, library, iCloud folder, updates, phone remote server, drawing slides into pictures and PDFs, presenting windows | `main.js`, `preload.js` |
| Shared helpers, icons, menus, modals | `src/js/util.js` |
| Fonts and the font menu | `src/js/fonts.js` |
| Presentation model, themes, layouts, media, undo | `src/js/model.js` |
| Drawing slides (shapes, text, pictures, tables, charts) | `src/js/render.js` |
| Animations and transitions | `src/js/anim.js` |
| Editor: slide list, canvas, selecting, moving, resizing, text editing | `src/js/editor.js` |
| Design / Animate / Transition / Layers panel | `src/js/panel.js` |
| Insert tools in the top bar | `src/js/insert.js` |
| Dashboard and Settings | `src/js/home.js` |
| The show, presenter view, phone remote settings | `src/js/player.js`, `src/remote.html` (the page phones open) |
| Export (PowerPoint, PDF, PNG, JPG) | `src/js/export.js` |
| Opening PowerPoint files | `src/js/pptx-import.js` |
| Starting up, menus, the update notice | `src/js/app.js` |
| Interface styles | `src/index.html`, `src/styles.css` |
| Download page | `index.html` and `docs/` (GitHub Pages, from the main branch) |
| Build and release | `.github/workflows/release.yml`, `RELEASE_NOTES.md` |
| App icons | `build/icon.icon` (Mac, built on macOS 26 with Xcode 26), `build/icon-win.png` (Windows), `build/icon.png` |

## Licensing notes

- **PowerPoint export** uses PptxGenJS (MIT), in `src/vendor/pptxgen.bundle.js` (it includes JSZip, MIT/GPLv3 dual-licensed, used under MIT). The app uses JSZip (MIT) and qrcode (MIT) from npm.
- **Icons** come from Iconify's public API, limited to sets licensed MIT, Apache 2.0 or ISC.
- Bundled fonts are SIL Open Font License, packaged from Fontsource. Satoshi is downloaded from Fontshare under the ITF Free Font License and isn't redistributed in this project.
- Exported PowerPoint files name the fonts you used. A computer that doesn't have a font installed shows a similar one instead.
