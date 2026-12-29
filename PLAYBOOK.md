# Radley's AI Playground: playbook

How this site works and the rules that protect it, for anyone (or any AI tool) working on it.

Public playground of random interactive ideas, each built by AI from a single prompt. Radley is a designer who works directly in code.

- Live: https://grafikremix.github.io/Playground/
- Repo: https://github.com/grafikremix/Playground

Read `src/experiments.js`, `src/boot.js` and `src/styles.css` before changing anything. Where the README disagrees with the code, trust the code: the README is out of date (it still describes a settings cog that no longer exists).

## The concept: protect this

**One prompt per idea, and at most one edit.** Each idea page shows the exact prompt, author, date and AI model.

- Store prompts and edit text verbatim: typos, casing and line breaks included.
- One edit maximum. An edited idea keeps both versions playable.
- Bug fixes, polish and clean redos are not the edit when Radley says so. Never add an edit, toggle or `Edited` badge unless he calls it the edit. If he hasn't said which it is, ask.
- Never change an idea's number. Number = array position + 1, so append new ideas at the end. The homepage shows newest first.
- Author defaults to Radley. Guests so far: Vanessa, Trish, Ryan Dioso.
- `model` is the model that actually built it. Never guess or copy it from the entry above.
- There is no roadmap. Don't invent one.

## Commands

    npm ci
    npm run dev
    npm run build
    npm run preview
    npm run stills -- <slug>    # needs the dev server running and Chrome installed

No lint, no `npm test`. Browser checks are standalone Playwright scripts in `scripts/`; several accept `WF_BASE=https://grafikremix.github.io/Playground` to run against the live site.

## Architecture

Vite 6 multi-page site, plain JavaScript modules, one stylesheet. No framework, TypeScript, backend or secrets. Don't add a framework.

| Path | Role |
|---|---|
| `src/experiments.js` | Source of truth: ideas, prompts, edits, credits, conventions |
| `src/landing.js` | Homepage |
| `src/boot.js` | Shared idea-page shell: HUD, Start gate, prompt window |
| `src/styles.css` | All styles and tokens |
| `src/specimens/<slug>.js` | Current version of an idea |
| `src/specimens/<slug>.original.js` | Original of an edited idea |
| `src/pages/<slug>.js` | Page entry that calls `boot` |
| `specimens/<slug>.html` | Thin HTML page |
| `src/lib/audio.js` | Shared audio context, iOS unlock, mute, synth helpers |
| `src/lib/canvas.js` | Safe canvas sizing for iOS |
| `src/lib/play.js` | `isLive()`, `showScoreHud()` |
| `src/lib/version.js` | Original/Edit selection |
| `src/lib/fresh.js` | Stale-build detection |
| `public/experiments/<slug>/` | Stills, audio, licences |

Each specimen exports `mount(stage, { preview, still, peek, version })` and returns a cleanup function.

- Unedited: `boot('slug', mount)`
- Edited: `boot('slug', { edit: mount, original: mountOriginal })`

Use `withBase()` for runtime asset paths: the base is `/Playground/` in GitHub Actions and `/` locally.

URL parameters: `?v=original|edit`, `?peek=1` (muted tile preview), `?still=1` (posed for capture). `_b=<sha>` is added automatically to bypass stale caches. A clean open always lands on Edit.

## Add an idea

1. Append an entry to `src/experiments.js` with the verbatim prompt.
2. Add `src/specimens/<slug>.js`, `src/pages/<slug>.js` and `specimens/<slug>.html`.
3. Wait for `isLive()`, use the shared audio and canvas helpers, and gate scores with `showScoreHud()`. Tiles and Peek never show scores or counters.
4. Run `npm run stills -- <slug>`.
5. Check mobile and desktop, build, push to `main` and verify live.

## Add the one edit

1. Copy the current specimen to `<slug>.original.js` and leave it playable.
2. Build the edit in `<slug>.js`.
3. Add the `edit` object: verbatim text, date, author, model, any credits.
4. Pass both mounts to `boot`, keep best scores separate, regenerate the still.

## Design

Dark Tron, 80s electric, oscilloscope and CRT, in ice blue. It applies to every idea, whatever style the prompt asks for. It should feel authored by one designer with high taste: tactile, playful, polished, never templated.

- Reuse the tokens in `src/styles.css`. Interface chrome stays ice blue, never green. Artwork may use other neons: magenta `#ff4fd8`, orange `#ff9a3a`, gold `#ffe08a`, aqua `#7dffea`.
- Panels, tiles, buttons, modals: `--border-hairline`, 2px radius, translucent dark glass with light blur, faint ice glow.
- Silkscreen for display, IBM Plex Mono for text. Silkscreen looks all caps, so use Plex Mono where sentence case matters.
- Mobile first. Touch targets at least 44px. Idea controls sit in one bottom bar that respects the safe area.
- The caret is a blinking 1px vertical line, never a block.
- Respect `prefers-reduced-motion`.
- Layers: bottom bars 30, `.bm-modal` 40, waiting dim 90, timer 91, refresh 95, prompt window 200, top HUD 210, Start 220, CRT 400.
- Homepage has no footer or explanatory copy.

**Sound:** every action has a matched sound: tasteful, quiet, no clipping. Synthesize through `src/lib/audio.js` by default. Credit outside sounds and libraries in the prompt window with a GitHub link, and check licences first.

**Copy:** short, dry, first person ("Tap to pop, drag to move. They bark."). Lowercase idea titles, sentence case elsewhere, typographic apostrophes. No marketing filler, emoji or sparkle icons.

## iOS

- Unlock audio inside a real tap and keep retrying until the context is running.
- Never size a canvas from a zero-height box; use `src/lib/canvas.js`.
- Full-screen input layers must not cover bottom controls. `preventDefault` on touchstart can kill button taps.
- Set up input before, and separately from, the renderer. Provide renderer fallbacks.
- Don't send `.ogg` to Safari.
- **A real iPhone is the final check.** Automated tests have passed here while the phone failed. Headless WebKit can't confirm sound and has no real multi-touch. Say plainly what was tested and what wasn't.

## Deploy

- **Pushing to `main` publishes to production.** There is no staging site. Build and test first.
- Ship straight to `main` once it builds and the checks pass. No preview or sign-off: Radley finds out what was made by playing it on the live site. That surprise is part of the concept.
- Keep commit messages short and human.
- To confirm a deploy, wait until https://grafikremix.github.io/Playground/version.json matches the pushed commit.
- To roll back, revert the commit on `main` and push.
- Leave PR #2 (`cursor/comps-dark-64dd`) alone. Never merge it.

## Known issues

- Beat machine streams drums, keys, bass, guitar and synth samples from `smpldsnds.github.io` and `gleitz.github.io`. If either is down, those instruments fail.
- Beat machine sound on a real iPhone is unconfirmed since the sample upgrade.
- Beat machine credits are incomplete: FluidR3 soundfonts, Kenney and the electric piano source are missing.
- `src/studio.js` still has unfilled placeholders. `src/lib/dither.js` and `src/lib/motion.js` are unused.
