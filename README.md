# AI Video Studio

A web studio and Android client for turning a written idea or script into a short AI-generated video. The clients call a small Node.js API, which keeps the Replicate API token on the server.

## What it does

- Accepts a script/scene idea and a visual direction.
- Sends a cinematic prompt to a configurable Replicate text-to-video model.
- Tracks generation status and previews the resulting video.
- Includes a web UI for GitHub Pages and a native Android client.

Video generation is performed by Replicate and may incur provider charges. The selected model controls available duration, resolution, quality, and output format. This app does not promise a specific “Hollywood” result.

## Deploy the web app

1. In GitHub, open **Settings → Pages** and select **GitHub Actions** as the build source. The workflow deploys `web/` on pushes to `main`.
2. Deploy `backend/` as a Node web service (for example, on Render using the included `render.yaml`).
3. Configure these backend environment variables:
   - `REPLICATE_API_TOKEN`: Replicate API token; keep it only in the backend's secret settings.
   - `REPLICATE_MODEL`: Replicate text-to-video model slug in `owner/name` format.
   - `APP_ACCESS_TOKEN`: a long random access code shared with intended users.
   - `ALLOWED_ORIGINS`: comma-separated allowed web origins, including `https://triptigaun-hash.github.io`.
4. Open the Pages URL. Enter the backend URL and the app access code in Settings.

Choose a Replicate model that accepts an `input.prompt` string and returns a video URL as a string or a list of strings. The app forwards the story and visual direction as that prompt; model-specific parameters such as duration and aspect-ratio controls are not passed through in this first version.

Never put `REPLICATE_API_TOKEN` in GitHub Pages, Android source, or an APK. The app access code is not a substitute for user accounts; share it only with people allowed to use the paid generation backend.

## Run locally

Run the API from `backend/` with Node.js 20+:

```sh
REPLICATE_API_TOKEN=your-token \
REPLICATE_MODEL=owner/model \
APP_ACCESS_TOKEN=choose-a-long-random-value \
ALLOWED_ORIGINS=http://localhost:8080 \
node server.mjs
```

In another terminal, serve `web/` on port 8080 (for example, `python3 -m http.server 8080 -d web`). Set the API URL to `http://localhost:8787` and enter the app access code.

## Android

Open the `android/` directory in Android Studio, build and run `app`. In the app settings, enter the deployed API base URL and app access code. Use HTTPS for deployed services. The Android app does not contain the Replicate API token.

## Notes

- The initial version submits one prompt per generation. It does not automatically split long scripts into edited multi-scene movies.
- Generation time and output depend on the selected Replicate model and its current API schema.
- Generated media URLs are provided by the model provider; save videos you want to keep.
