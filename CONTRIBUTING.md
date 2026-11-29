# Contributing

Thank you for looking at Snow Globe. Issues and pull requests are welcome, whether a person or a
coding agent wrote them: point an agent at [AGENTS.md](AGENTS.md) first.

`main` is protected: nothing is pushed to it directly. Every change is a pull request that needs CI
green and an approving review from a maintainer before it is merged.

## Set up

Node 22.12+ (CI runs 24) and Python 3.9+, to build the package yourself.

```sh
cd frontend
npm ci
npm run typecheck
npm test
cd ..
python create_package.py
```

## See your change, with a fake studio

With [ayon-docker](https://github.com/ynput/ayon-docker) checked out beside this repository and
[uv](https://docs.astral.sh/uv/) installed (it fetches Python 3.10+ and the simulator's one dependency):

```sh
echo "AYON_SERVER_URL=http://localhost:5000" > .env           # your local server
echo "AYON_API_KEY=<a service user's key>" >> .env           # Studio settings > Users > add a service user
python create_package.py --install-dir ../ayon-docker/addons   # build and install; restart the server if server/ changed
uv run --env-file .env tools/simulate.py seed                  # fake users and projects
uv run --env-file .env tools/simulate.py run                   # fake artists publishing, until Ctrl+C
uv run --env-file .env tools/simulate.py clean                 # delete what seed created
```

The simulator refuses to run against a server that is not local.

## Before you open a pull request

- Typecheck is clean, the tests pass, `python create_package.py` builds: CI checks the three.
- A rule (what counts as delivered, where a workshop stands) lives in `frontend/src/model/` with a test.
- A change of look comes with a before and an after picture.
- No new dependency without a word on why; the stack is small on purpose.
- Interface text is in English. The central building is the Studio.
- If the page makes a new request to AYON, say so in `docs/footprint.md`.

[AGENTS.md](AGENTS.md) has the map of the code, the vocabulary and the invariants.

## Releasing

Push a tag `v<version>` matching `package.py`: the release workflow builds `snowglobe-<version>.zip`
and attaches it to a GitHub release.

## Licence

Contributions are accepted under the [Apache License 2.0](LICENSE), as the rest of the project.
Only add 3D models or pictures you have the right to redistribute, and name them in [NOTICE](NOTICE).
