# b-wrap26-render

Draws a wrap for b-wrap26 (b-oss#1087; design in [docs/b-wrap26/](../../docs/b-wrap26/)): each card as
a 1080×1920 JPEG, a `manifest.json` with each card's linked areas and text description, and a silent
MP4 when asked for. In goes the figures from `b-wrap26-core`'s `buildStats`, as JSON.

It runs in a container (headless Chromium and ffmpeg), the same image locally and deployed:

```bash
npm run image -w @b-oss/b-wrap26-render
packages/b-wrap26-render/scripts/render-local.sh figures.json out-dir --video
```

While drawing, the page runs no script and can load only the bundled fonts and photos from
`PHOTO_HOSTS`. A card whose photo cannot be fetched fails the whole render (`MissingPhotoError`), so a
holed wrap is never stored; a few missing cover thumbnails are tolerated.

The web service calls it over HTTP: `--serve <port>`, then `POST /render` with the figures answers with
the manifest and the images (base64); `POST /video` with `{"images": [base64 JPEG, …]}` answers with
the MP4. It does one job at a time, of either kind, and answers 503 while busy.
