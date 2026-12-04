# Starter videos for Watch

The 16 videos in `docs/videos/` are posted by the official @chompo account and always show on Watch
(app: `src/data/starter-videos.ts`, website: `STARTER_ORDER` in `docs/index.html`).
They're made from Chompo's own recipe photos (`docs/recipes/`) and music (`assets/sounds/`), so there's nothing to license.

To re-make them: `recipes.js` here holds the recipe text (copied from `supabase/seed/starter_posts.sql`,
with `id` set to `r1`…`r16`), then `node render.js r1 r2 r3`. Each MP4 is 720×1280 with music. Make a small cover with
`ffmpeg -i out-r1.jpg -vf scale=540:-1 -q:v 5 ../../docs/videos/r1.jpg`.
