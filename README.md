# Najeeb AI with Camera + Gemini image understanding

## Included
- Existing Najeeb AI chat UI and original voice features retained.
- Camera button beside microphone.
- Front/back camera switching, photo capture, preview, retake.
- Gallery image selection.
- Sends image and question to a backend endpoint for Gemini vision analysis.
- Gemini key is read only by the backend from `.env`; it is not in browser HTML/JS.

## Run locally
1. Install Node.js 18 or newer.
2. In this folder, run `npm install`.
3. Copy `.env.example` to `.env`.
4. Put your Gemini API key in `.env` as `GEMINI_API_KEY=...`.
5. Run `npm start`.
6. Open `http://localhost:3000` in Chrome.

Camera access requires HTTPS or localhost. For Android phone testing over the internet, deploy the Node backend and frontend together on an HTTPS host. Do not put the API key in `public/index.html`, client JavaScript, or a public repository.

## Important
The original text chat still uses its built-in local demo reply function. Image understanding uses Gemini through `/api/analyze-image`. A full Gemini-powered text chat can be added separately without changing the camera integration.
