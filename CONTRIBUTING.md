# Contributing

Thank you for looking at Snow Globe. Issues and pull requests are welcome.

## Set up

Node 22.12+ (CI runs 24, see `.nvmrc`) and Python 3.9+.

```sh
cd frontend
npm ci
npm run typecheck
npm test
cd ..
python create_package.py
```

To see your change, install the addon into a local [ayon-docker](https://github.com/ynput/ayon-docker)
and feed it with the simulator: see "Develop against a local AYON" in the [README](README.md).

## Before you open a pull request

- Typecheck is clean, the tests pass, `python create_package.py` builds: CI checks the three.
- A rule (what counts as delivered, where a workshop stands) lives in `frontend/src/model/` with a test.
- A change of look comes with a before and an after picture.
- No new dependency without a word on why; the stack is small on purpose.
- Interface text is in English. The central building is the Studio.
- If the page makes a new request to AYON, say so in `docs/footprint.md`.

[AGENTS.md](AGENTS.md) has the map of the code, the vocabulary and the invariants.

## Licence

Contributions are accepted under the [Apache License 2.0](LICENSE), as the rest of the project.
Only add 3D models or pictures you have the right to redistribute, and name them in [NOTICE](NOTICE).
