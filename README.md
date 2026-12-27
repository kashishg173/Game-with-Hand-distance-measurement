# Safecracker

A browser game controlled by the distance between your hand and an ordinary webcam. Find three hidden distances to open each safe.

**[Play it in your browser](https://kashishg173.github.io/Game-with-Hand-distance-measurement/)**

![Safecracker during play, with the hand on a hidden spot](docs/playing.png)

## How to play

1. Move your open hand slowly towards and away from the camera.
2. Stop when you hear a click and the background turns yellow.
3. Make a fist to lock in the spot.

Wrong guesses and sudden moves raise the alarm. There are five safes, each harder than the last. You can also play with a mouse.

## Run locally

Requires Python 3, a webcam and a recent version of Chrome or Edge.

```bash
cd web
python3 -m http.server 8347
```

Open <http://localhost:8347>. The first visit downloads the hand-tracking model (about 11 MB). Video is processed in the browser and never uploaded.

## How it works

[MediaPipe Hand Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker) locates 21 points on the hand. The game converts them to a distance:

- **Distance:** `scale / palm size in pixels`, with the scale set by a short calibration at 40 cm.
- **Tilt correction:** distance is calculated from both palm width and palm length, and the closer result is used.
- **Smoothing:** a One Euro filter reduces jitter while keeping lag low.
- **Fist detection:** compares fingertip and knuckle distances from the wrist.

Accuracy depends on careful calibration and good lighting. To measure it against a ruler, choose **Test the accuracy** on the start screen.

## Project structure

| Path | Purpose |
|---|---|
| `web/js/hand.js` | Distance, calibration, smoothing and fist detection |
| `web/js/game.js` | Game rules |
| `web/js/tracker.js` | Webcam and MediaPipe |
| `web/js/main.js`, `view.js` | Screens, input and drawing |
| `web/js/storage.js`, `audio.js` | Saved progress and sound |
| `web/js/accuracy.js`, `stats.js` | Accuracy test |
| `web/tests/` | Unit tests |
| `main.ipynb` | Original OpenCV prototype, not used by the game |

Built with plain JavaScript, HTML and CSS, with no build step. To run the tests (Node 22 or newer):

```bash
cd web
npm test
```

## Credits

- Concept and `main.ipynb`: based on a cvzone hand-distance tutorial
- Sounds (CC0): [Kenney](https://opengameart.org/content/50-rpg-sound-effects) and [100 CC0 metal and wood SFX](https://opengameart.org/content/100-cc0-metal-and-wood-sfx)
- Font: Barlow Semi Condensed (SIL Open Font License)
