# noise-check

Checks on fresh cloud Windows machines (GitHub Actions) of how Fingerprint.com scores a browser window with each
of three noises (canvas, audio, ClientRects) on or off. Test scripts and results only; the kernel used is a
prerelease of this repository, not a release.

- `noise-check.mjs`: opens the check page in a new temporary profile, notes the scores (no IP) and what the page reads
- `base-groups.json`: the switches of a new window, and of plain Google Chrome
- `.github/workflows/noise1.yml`: round 1 (each noise on / off, released kernel); results in `results-1/`
- `.github/workflows/noise2.yml`: round 2 (test kernel: two ways of changing the audio; the test switch did not reach the page, so its gain groups are the old noise); results in `results-2/`
- `.github/workflows/noise3.yml`: round 3 (round 2 redone with the switch fixed); results in `results-3/`
- `.github/workflows/noise4.yml`: round 4 (released kernel: canvas and ClientRects together, audio real); results in `results-4/`
