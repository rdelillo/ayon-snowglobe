"""Build the addon: `python create_package.py [--install-dir <server addons dir>]`.

Produces package/snowglobe-<version>.zip, ready to upload to AYON.
With --install-dir, also copies the addon into a local server's addons folder.
"""

import argparse
import runpy
import shutil
import subprocess
from pathlib import Path

ROOT = Path(__file__).parent
FRONTEND = ROOT / "frontend"


def read_version() -> str:
    return runpy.run_path(str(ROOT / "package.py"))["version"]


def build(target: Path) -> None:
    if not (FRONTEND / "node_modules").exists():
        subprocess.run("npm ci", cwd=FRONTEND, shell=True, check=True)
    subprocess.run("npm run build", cwd=FRONTEND, shell=True, check=True)
    shutil.rmtree(target, ignore_errors=True)
    shutil.copytree(ROOT / "server", target / "server")
    shutil.copytree(FRONTEND / "dist", target / "frontend" / "dist")
    for name in ("package.py", "LICENSE", "NOTICE"):
        shutil.copy(ROOT / name, target)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--install-dir", type=Path)
    args = parser.parse_args()

    version = read_version()
    staging = ROOT / "package" / f"snowglobe-{version}"
    build(staging)
    shutil.make_archive(str(staging), "zip", staging)
    print(f"Created {staging}.zip")

    if args.install_dir:
        installed = args.install_dir / "snowglobe" / version
        shutil.rmtree(installed, ignore_errors=True)
        shutil.copytree(staging, installed)
        print(f"Installed to {installed}")


if __name__ == "__main__":
    main()
