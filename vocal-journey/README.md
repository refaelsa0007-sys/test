# Vocal Journey – AI Vocal Coach

Piano-led vocal training in the browser. The piano plays a phrase, you sing it back,
the microphone is analysed note by note, and the exercise moves by one semitone.
The full demonstration plays for a new exercise or after a miss; between keys the piano gives a chord cue.

- `index.html`, `app.css`, `js/` – the app (React 18 + htm, no transpile step)
- `dist/vocal-journey.html` – the same app as one self-contained file

| Module | File |
|---|---|
| Music theory | `js/music.js` |
| Pitch detection (YIN, noise gate, smoothing) | `js/pitch.js` |
| Exercise library and generator | `js/exercises.js` |
| Ear training questions and levels | `js/ear.js`, `js/ui-ear.js` |
| Scoring (melody alignment, pitch, timing, stability) | `js/scoring.js` |
| Audio engine, piano, microphone, speech | `js/audio.js` |
| Progress storage | `js/storage.js` |
| Adaptive planning, key ladder, session loop | `js/training.js` |
| Interface | `js/ui-parts.js`, `js/ui-session.js`, `js/ui-app.js` |

## Run

Browsers allow the microphone only over HTTPS or on localhost:

    cd dist && python3 -m http.server 8080 --bind localhost
    # open http://localhost:8080/vocal-journey.html

## Develop

    npm install
    npm test            # engine and training logic
    npm run build       # rebuild dist/vocal-journey.html
    NODE_PATH=$(npm root -g) npm run test:e2e   # needs Playwright

The tests use a synthetic voice to check the analyser. The app itself has no simulated input.
