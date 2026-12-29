# Driving physics and centered camera QA

## Changes

- Engine and transmission profiles: torque by RPM, individual gear and final-drive ratios, shifting and clutch response, aerodynamic drag and rolling resistance, reverse limits and separate EV behavior.
- Two-axle chassis: speed-sensitive steering and finite steering rack rate, lateral slip angles, traction ellipse, weight distribution, yaw inertia and body-frame integration. This is a calibrated game simulation, not a four-wheel commercial engineering simulator.
- Service/parking brakes: independent brake-pressure dynamics, directional interlock, grip-aware axle force, ABS-equivalent service braking and rear handbrake lock.
- Suspension: damped ride height and body attitude, terrain grade, independent curb support.
- Cameras: centered chase/far/hood/default orbit; no yaw lag or sideways shake; deliberate orbit and cockpit free-look preserved. Wall clearance is immediate with damped recovery; chase distance, height and FOV are eased without lateral offset.

## Run

```sh
node tests/driving-qa.cjs index.html
node tests/dynamics-qa.cjs index.html
node tests/camera-centered-qa.cjs index.html
node tests/controls-qa.cjs index.html
node tests/model-qa.cjs index.html
node tests/geometry-qa.cjs index.html
node tests/road-fix-qa.cjs index.html
node tests/streets-qa.cjs index.html
node tests/logic-smoke.cjs index.html
```

Tests execute bundled Three.js and actual game physics with a mock DOM and WebGL renderer; no claim is made about real GPU/device FPS or physical-car certification.

## Regressions

- Controls: 19 groups, 0 failures.
- Model: 20 groups, 0 failures; 24 cars, 13 maps, all five cameras, damage/replay/reset and model transitions.
- Geometry: 10 groups, 0 failures.
- Road support: 5 groups, 0 failures.
- Streets: 15 groups, 0 failures.
- Logic smoke: 0 errors.
- Centered cameras: 6 groups, 0 failures. Across 300 heading / impact-shake samples the lateral position and look direction error stayed below 1e-8 in game units. Orbit reset, wall compression/recovery, speed easing, gesture threshold and cockpit offset were checked.
- Chassis: 2 quantitative groups, passed, including parking/reverse/high-speed radius and three integration step rates.

## Integrated driving tests (14/14 passed)

Measured on the exact 1,053,367-byte integrated candidate (SHA-256 `8f5c4d3dceec9159b2153620ef0edec5692a398ebebc3a70301969bdfda1c1de`).

| Measurement (Solaris) | Result |
| --- | ---: |
| 0–60 km/h | 4.50 s |
| 0–100 km/h | 9.43 s |
| Observed maximum speed | 184.5 km/h |
| 100–0 dry | 42.20 m |
| 100–0 wet | 48.13 m |
| 100–0 ice | 142.50 m |
| Handbrake test: 60 km/h, full right, 1.5 s | 41.28 km/h forward component, 1.31 rad/s peak yaw |
| Centered chase angular cases | lateral error effectively zero |

Integrated driving QA also checks reverse direction interlock and maximum speed,
parking and high-speed steering, all 24 vehicle profiles, matched physics
across HD/Eco+ and fixed step sizes, curb/ramp contacts, body pitch response
and recovery. The first integration exposed excessive handbrake yaw; the tire
force/recovery model was corrected and the full suite rerun. All original
regressions passed again on this exact final candidate.

Real-world handling depends on tire compound, exact trim, loading, conditions
and driver input; these results are simulation measurements, not claims that
a particular physical vehicle was tested. Mobile GPU FPS was not measured.
