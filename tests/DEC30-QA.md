# Yura-190: independent release checks (2026-12-30)

## Baseline

Fresh `main` at `966bbc694fe964ad751d856dedfed38c42c51ee8`: existing regression runner passed 24/24 processes and 182 explicitly counted groups. The independent suite completed 720 distinct car-map-quality pairings (15 maps × 24 cars × 2 modes: Eco+ and HD), 129,600 real JavaScript physics steps and 1,440 submissions to a mock renderer. No non-finite motion, wheel or camera state; every combination moved after throttle.

Reproduced a GPS modal bug on 966bbc6: while the navigator was visible, a keyboard `P`, then `W`, then `C`, resumed driving, advanced the simulation by 0.333 s / the car by about 0.12 m, and changed the camera. New regression checks this flow using bubbled DOM-style keyboard events and the game's own animation-frame loop. It also checks that the modal returns to the actual prior pause state and that mobile input works again after closing it.

Independent checks for simultaneous throttle/steering, pointer cancellation, rotation/blur, replay preserving race state, and service switching invalidating ranked attempts passed the baseline. A check can be green on the baseline by design; it protects against a regression rather than claiming a new behavior.

## Repeatable commands

```sh
python tests/astra-regression.py index.html --jobs 2 --logs /tmp/yura-dec30-regression
node tests/dec30-integration-qa.cjs index.html
QA_MATCH='GPS modal' node tests/dec30-integration-qa.cjs index.html
```

The final command samples just the GPS assertion. Failure there is expected against the previous revision.

## Test scope

These tests execute the same bundled JavaScript and Three.js math/geometry as the shipped page; the browser DOM events, animation frame clock and renderer are test doubles. The viewports are simulated dimensions (390×844 portrait and 844×390 landscape), not physical-device measurements. Calls to the renderer are submissions, not GPU benchmarks. Software-browser or hardware FPS requires separate measurement. On this environment the `/usr/bin/chromium` wrapper exists but its target binary is absent; no headless browser setup was installed for this check.

## Frozen release candidate

- Shipped HTML candidate SHA-256: `1422d817d22260d75246f53370c6c83e746efb287e02dab189cc13bce9461bcf`. The test runner matched all code against this exact byte sequence.
- Regression processes: **30/30 passed**; **223 runner-counted groups**. The existing runner counts the pass-drive suite as one group even though the frozen build prints 4 explicit passing reports there.
- Independent cross-feature suite: **4/4** passing reports.
  - 720 pairings moved, steered, and braked without a non-finite or stationary case, with 1,440 mock render submissions.
  - With GPS visible, pause, throttle, and camera shortcuts do not modify the live drive. Closing returns to the previous pause state and restores touch.
  - Simultaneous wheel and throttle, pointer cancellation, rotation and blur do not leave controls engaged.
  - Replay returns to the exact sampled live state without advancing the challenge timer. Service toggles unrank correctly, and restart clears history.
