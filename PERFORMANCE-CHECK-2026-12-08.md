# Frame rate check, 2026-12-08

Target: 100 fps (a frame every 10 ms). Tool: `node scripts/perf-fps.mjs <checkout> [soldiers]`: private server and
client, headless Chrome with vsync off, RTX 3050 Laptop, mains power, 1920 wide, new world (seed 42).

| Version | Scene | fps (average) | frame p95 | game CPU avg / p95 |
|---|---|---|---|---|
| Playing before today (02fb288d) | town | 170, 172 | 9.4, 9.5 ms | 4.6-4.8 / 5.8-5.9 ms |
| New | town | 164, 168 | 10.1, 9.5 ms | 5.1 / 6.4-6.6 ms |
| Playing before today | crowd (600 soldiers) | 112, 81 | 14.6, 27.6 ms | 7.1-9.1 / 9.2-12.6 ms |
| New | crowd | 102, 105 | 16.2, 15.5 ms | 7.7-8.2 / 9.9-10.3 ms |

- Town holds 100 fps with room to spare.
- The 600-soldier crowd averages about 100 fps but does not hold it: the slowest 1 in 20 frames take about 16 ms.
- Crowd runs vary a lot between each other, so a difference of 10 fps between versions is not meaningful. The new
  version may cost about 0.4 ms more CPU per town frame; two runs each is too few to be sure.
- This laptop's screen is 60 Hz, so frame rates above 60 cannot be seen on it.
- Costs in the crowd: drawing about 7 ms, applying the server's snapshot about 5 ms. Those two are the next work if
  the crowd must hold 100 fps.
- Not measured: a developed late-game town, a raid in progress, or play in a normal Chrome window.
