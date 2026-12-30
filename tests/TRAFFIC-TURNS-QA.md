# Ukrainian city NPC turning update

A stable subset of curb-lane cars can turn right at the five signed arterial junctions and later rejoin from a side street. Buses retain their existing route and stops. The 20 geometry/approach combinations follow 7.5 m centreline-radius quarter circles; corner speed follows surface condition. A blocked exit or active outgoing crosswalk makes a car wait before the painted line. A turning driver checks a swept set of near-term positions through the exit. Signal logic and rendered lights use the same phases, including two all-red intervals (2.5 seconds in each 24-second signal cycle). Default density stays four cars.

Run `node tests/traffic-turns-qa.cjs`, `node tests/traffic-qa.cjs`, and `node tests/road-fix-qa.cjs`. Eight new groups passed, plus seven pre-existing traffic and five road-marking checks. Tested real embedded game logic and Three.js with mocked DOM and render submission; no real device FPS claim.

- 21,780 paved-road footprint probes across all 20 curve/approach combinations, zero off-road points.
- All four approach/exit movement types reach the correct lane; peak dry curve speed in the scripted approach 5.67 m/s (20.4 km/h), no collision or yaw jump.
- Exact red-line stop, pedestrian occupation and blocked exit tests; all routes resume when clear.
- Four turns across 260 simulated seconds in each graphics profile, four visible cars before/after reset.
- Replay returns the exact live turn state and resumes without snapping.
- 90 simulated seconds with 10 pedestrians around the live junction: 1,609 individual crossing-state probes and zero car/pedestrian overlaps in this scenario.
