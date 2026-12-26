# Pitch Master

Hear a piano note, sing it back, hold it for a second. React 18 with Tailwind CSS and the
native Web Audio API; there is no audio library.

## Run

`dist/pitch-master.html` is the whole game in one file. Browsers only open the microphone over
HTTPS or on localhost, so serve it:

    cd dist && python3 -m http.server 8080    # then open http://localhost:8080/pitch-master.html

Or upload it to any HTTPS host. It needs no backend. Fonts load from Google Fonts and fall back
to system fonts offline.

## Develop

    npm install
    npm run build    # Tailwind -> css/app.css, then dist/pitch-master.html and standalone.txt
    npm test         # pitch detection, hold logic, scoring, note choice
    npm start        # http://localhost:8080

| File | Contents |
| --- | --- |
| `js/dsp.js` | YIN pitch detector, smoothing, hold tracking, scoring, piano synthesis (pure) |
| `js/audio.js` | Playback, microphone chain, and the gate that mutes detection while the piano sounds |
| `js/game.js` | Modes, difficulty, round flow |
| `js/store.js` | Settings, records, statistics and history in localStorage |
| `js/instruments.js` | Piano, tuning meter, pitch trace, microphone ring |
| `js/app.js` | Screens |

## Rules worth knowing

- Within 15 / 30 / 50 cents scores 100 / 75 / 50, otherwise 0. Consecutive hits add 10, 20 … up to 50.
- A note near the target locks after 1 second. A note more than 50 cents out locks after 2, so there
  is time to hear the mistake and correct it.
- The score uses the mean pitch of the last second, so vibrato is judged by its centre.
- The octave counts: the right note an octave away scores 0. Measure your range first.
