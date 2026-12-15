# Bonsai guided demo video

Widescreen 1920×1080 HyperFrames project and rendered video for the “One rule changes the result” walkthrough. The voice is Kokoro `am_michael` (male). The cut pairs a real guided capture of the app with verified backtest values.

## Files

- `video/Bonsai-Guided-Demo.mp4` — rendered H.264 video
- `video/Bonsai-Guided-Demo.srt` — captions
- `hyperframes/index.html` — editable HyperFrames composition
- `hyperframes/assets/screen/` — captured app screens and walkthrough footage
- `hyperframes/assets/screen/walkthrough-source.webm` — original capture; `walkthrough.mp4` is its browser-compatible render source
- `hyperframes/narration/` — source narration text
- `hyperframes/assets/voice/` — generated narration clips
- `hyperframes/capture.mjs` — Playwright capture recipe for the guided app walkthrough

## Preview and render

From the repository root, start the local guided demo with `yarn demo`. In another terminal, capture the interaction with `node media/bonsai-guided-demo/hyperframes/capture.mjs`. With HyperFrames 0.10.43 installed, preview the edit before rendering; the preview serves the actual composition so you can scrub narration and footage together.

```sh
hyperframes preview media/bonsai-guided-demo/hyperframes
hyperframes check media/bonsai-guided-demo/hyperframes
hyperframes render media/bonsai-guided-demo/hyperframes \
  --resolution 1080p --fps 30 --quality high \
  --output media/bonsai-guided-demo/video/Bonsai-Guided-Demo.mp4
```

For regenerating narration with HyperFrames' local voice engine, install `kokoro-onnx` and `soundfile` for Python 3 and run `hyperframes tts --text-file <script> --voice am_michael --output <clip.wav>` for each file in `hyperframes/narration/`.

The original capture and historical market data are from the local demo run on 2026-12-16. The 15-minute comparison uses 672 bars from 2,016 completed five-minute candles (SHA-256 `21a93992233bfdeb7acb7d03d98e5fe8c206d0c8259082189241f70620a3587a`). Baseline RSI below 30 produced 13 fills and −$31.02 net P&L; RSI below 40 produced 23 fills and −$41.10. The last inspected buy had prior-close RSI 37.32, next open $61.44, simulated fill $61.75, and a $0.30 fee. These are results for that historical interval, not a forecast or trading recommendation.
