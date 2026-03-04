# XUNFEI API TEST

A modern, simple web tool for testing Xunfei's ASR (Speech to Text) and TTS (Text to Speech) services.

## Features

- **ASR (Voice to Text)**:
    - **Rapid Transcription**: Upload audio files (`.wav`, `.mp3`, `.m4a`) for batch transcription.
    - **Real-time Voice Input**: Live microphone input using `AudioWorklet` for low-latency streaming transcription.
- **TTS (Text to Voice)**:
    - Online Speech Synthesis with multiple voice support (default: `xiaoyan`).
    - Integrated audio player for immediate playback.
- **Modern UI**: Clean, responsive interface built with Vanilla JS, CSS, and HTML.
- **Secure Backend**: Node.js server to handle API signatures and proxy WebSocket connections securely.

## Tech Stack

- **Frontend**: HTML5, Vanilla CSS, JavaScript (ES6+), AudioWorklet.
- **Backend**: Node.js, Express, `express-ws`, `node-fetch`.

## Setup Instructions

1. **Clone the repository**:
   ```bash
   git clone <repository-url>
   cd XUNFEI_API_TEST
   ```

2. **Install dependencies**:
   ```bash
   npm install
   ```

3. **Configure API Credentials**:
   Edit `server.js` and replace the placeholder values with your actual Xunfei credentials:
   ```javascript
   const APP_ID = 'YOUR_APP_ID';
   const API_KEY = 'YOUR_API_KEY';
   const API_SECRET = 'YOUR_API_SECRET';
   ```

4. **Run the server**:
   ```bash
   node server.js
   ```

5. **Access the tool**:
   Open your browser and navigate to `http://localhost:3002`.

## Project Structure

- `server.js`: Main Express server with WebSocket proxying.
- `xf-helper.js`: Utility class for generating HMAC-SHA256 signatures.
- `public/`: Frontend assets.
    - `index.html`: Main UI structure.
    - `app.js`: Frontend logic for ASR, TTS, and microphone capture.
    - `style.css`: Modern styling.
    - `recorder-worker.js`: AudioWorklet processor for PCM audio capture.

## License

MIT
