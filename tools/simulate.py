# /// script
# requires-python = ">=3.10"
# dependencies = ["ayon-python-api"]
# ///
"""A fake studio to develop the snow globe against. It refuses to run on a server that is not local.

    uv run --env-file .env tools/simulate.py seed    create users and projects
    uv run --env-file .env tools/simulate.py run     publish and review until Ctrl+C
    uv run --env-file .env tools/simulate.py clean   delete the users and projects it created

Needs AYON_SERVER_URL and AYON_API_KEY (a service user) in the environment.
"""

import argparse
import os
import random
import time
from urllib.parse import urlparse

import ayon_api

# name -> (code, assets, sequences, shots per sequence)
PROJECTS = {
    "sim_commercial": ("scom", 4, 1, 6),
    "sim_series": ("sser", 10, 3, 8),
    "sim_feature": ("sfea", 20, 5, 12),
}
ARTISTS = ["sim_anna", "sim_boris", "sim_chloe", "sim_diego", "sim_emma", "sim_farid"]
# The browser test user: sees the first two projects only.
OBSERVER = "snowglobe_artist"

# Renders publish from the farm: the snow globe knows it by the machine's name.
FARM_TASKS = {"Lighting", "Compositing"}
FARM_MACHINE = "sim-farm-01"

ASSET_TASKS = ["Modeling", "Rigging", "Lookdev"]
SHOT_TASKS = ["Layout", "Animation", "Lighting", "Compositing"]
PRODUCT_TYPES = {
    "Modeling": "model",
    "Rigging": "rig",
    "Lookdev": "look",
    "Edit": "plate",
    "Layout": "layout",
    "Animation": "animation",
    "Lighting": "render",
    "Compositing": "render",
}

server = urlparse(os.environ.get("AYON_SERVER_URL", "")).hostname
if server not in ("localhost", "127.0.0.1"):
    raise SystemExit(f"Refusing to simulate on {server}: not a local server")

api = ayon_api.get_server_api_connection()


def existing_users() -> set[str]:
    return {user["name"] for user in api.get_users()}


def seed() -> None:
    existing = existing_users()
    for user in [*ARTISTS, OBSERVER]:
        if user not in existing:
            api.create_user(user, attrib={"fullName": user.removeprefix("sim_").title()})

    for index, (project, (code, *size)) in enumerate(PROJECTS.items()):
        if not api.get_project(project):
            api.create_project(project, code)
            create_folders(project, *size)
        for user in ARTISTS + ([OBSERVER] if index < 2 else []):
            groups = api.get_user(user)["data"].get("accessGroups", {})
            api.set_user_access_groups(user, {**groups, project: ["artist"]})
        print(f"{project} ready")


def create_folders(project: str, assets: int, sequences: int, shots: int) -> None:
    def folder(name: str, folder_type: str, parent: str | None, task_types: list[str]) -> str:
        folder_id = api.create_folder(project, name, folder_type, parent_id=parent)
        for task_type in task_types:
            assignees = [random.choice(ARTISTS)]
            api.create_task(project, task_type.lower(), task_type, folder_id, assignees=assignees)
        return folder_id

    library = folder("assets", "Library", None, [])
    for number in range(1, assets + 1):
        folder(f"asset{number:02}", "Asset", library, ASSET_TASKS)

    for sequence_number in range(1, sequences + 1):
        sequence = folder(f"sq{sequence_number:02}", "Sequence", None, ["Edit"])
        for shot_number in range(1, shots + 1):
            folder(f"sq{sequence_number:02}_sh{shot_number * 10:03}", "Shot", sequence, SHOT_TASKS)


def run(interval: float) -> None:
    tasks = {project: list(api.get_tasks(project)) for project in PROJECTS}
    while True:
        project = random.choice(list(PROJECTS))
        task = random.choice(tasks[project])
        # Artists also save their work without publishing it: the sessions the snow globe shows.
        for _ in range(2):
            other = random.choice(tasks[project])
            save_workfile(project, other)
        version_id = publish(project, task)
        if random.random() < 0.3:
            review(project, version_id)
        time.sleep(random.uniform(0.5, 1.5) * interval)


# The application each department works in, as the end of its workfiles' names, and as AYON is told.
APPS = {
    "Modeling": [".ma", ".blend"],
    "Rigging": [".ma"],
    "Lookdev": [".spp", ".ma"],
    "Edit": [".hrox"],
    "Layout": [".ma"],
    "Animation": [".ma"],
    "Lighting": [".hip"],
    "Compositing": [".nk"],
}
HOSTS = {".ma": "maya", ".blend": "blender", ".spp": "substancepainter", ".hrox": "hiero", ".hip": "houdini", ".nk": "nuke"}


def save_workfile(project: str, task: dict) -> str:
    """Save the task's workfile as its artist, as the application would: one workfile per task and application.
    Returns the application's name."""
    artist = task["assignees"][0]
    ending = random.choice(APPS[task["taskType"]])
    path = f"{{root[work]}}/{project}/work/{task['id'][:8]}/{task['name']}{ending}"
    with api.as_username(artist):
        existing = next(iter(api.get_workfile_entities(project, task_ids=[task["id"]], paths=[path])), None)
        data = {"host_name": HOSTS[ending]}
        if existing:
            api.update_workfile_entity(project, existing["id"], data=data, updated_by=artist)
        else:
            api.create_workfile_entity(project, path, task["id"], data=data)
    print(f"{artist} saved {project}/{task['name']}{ending}")
    return HOSTS[ending]


# What each department loads to do its work: the pipeline, as links between versions.
UPSTREAM = {
    "Rigging": ["Modeling"],
    "Lookdev": ["Modeling"],
    "Layout": ["Modeling", "Edit"],
    "Animation": ["Rigging", "Layout"],
    "Lighting": ["Animation", "Lookdev"],
    "Compositing": ["Lighting"],
}
# The latest version each department of each project published, to be loaded downstream.
latest: dict[tuple[str, str], str] = {}


def publish(project: str, task: dict) -> str:
    """Publish the next version of the task's product, as the assigned artist, linked to what it loaded."""
    artist = task["assignees"][0]
    product_type = PRODUCT_TYPES[task["taskType"]]
    name = f"{product_type}{task['name'].title()}"

    host = save_workfile(project, task)
    with api.as_username(artist):
        product = api.get_product_by_name(project, name, task["folderId"])
        product_id = product["id"] if product else api.create_product(
            project, name, product_type, task["folderId"]
        )
        last = api.get_last_version_by_product_id(project, product_id)
        number = last["version"] + 1 if last else 1
        machine = FARM_MACHINE if task["taskType"] in FARM_TASKS else f"{artist}-pc"
        version_id = api.create_version(
            project, number, product_id, task_id=task["id"], author=artist,
            status="Pending review", attrib={"machine": machine}, data={"host_name": host},
        )
        api.update_task(project, task["id"], status="In progress")

    for upstream in UPSTREAM.get(task["taskType"], []):
        if (project, upstream) in latest:
            api.create_link(project, "reference", latest[project, upstream], "version", version_id, "version")
    latest[project, task["taskType"]] = version_id
    print(f"{artist} published {project}/{name} v{number:03}")
    return version_id


def review(project: str, version_id: str) -> None:
    """Add the version to the project's review session, then approve it or send it back."""
    reviewer = random.choice(ARTISTS)
    approved = random.random() < 0.7
    api.create_entity_list_item(project, dailies(project), version_id)
    with api.as_username(reviewer):
        api.update_version(project, version_id, status="Approved" if approved else "On hold")
        api.create_activity(
            project, version_id, "version", "comment",
            body="Looks good!" if approved else "Needs another pass.",
        )
    print(f"{reviewer} {'approved' if approved else 'sent back'} a version in {project}")
    if approved and random.random() < 0.5:
        deliver(project, version_id)


def deliver(project: str, version_id: str) -> None:
    """Deliver the version to the client, as AYON's Batch Delivery does: a new version, published by `batchdelivery`."""
    source = api.get_version_by_id(project, version_id)
    product = api.get_product_by_id(project, source["productId"])
    name = f"delivery{product['name'][0].upper()}{product['name'][1:]}"
    existing = api.get_product_by_name(project, name, product["folderId"])
    product_id = existing["id"] if existing else api.create_product(project, name, "delivery", product["folderId"])
    last = api.get_last_version_by_product_id(project, product_id)
    delivered = api.create_version(
        project, last["version"] + 1 if last else 1, product_id, task_id=source["taskId"], author=source["author"],
        status="Approved", data={"host_name": "batchdelivery"},
    )
    try:
        api.create_link(project, "generative", version_id, "version", delivered, "version")
    except Exception:
        pass  # A project without the generative link type: the delivery stands without it.
    print(f"delivered {project}/{name}")


def dailies(project: str) -> str:
    """The id of the project's review session, created on first use."""
    for session in api.get_entity_lists(project, fields=["id", "label"]):
        if session["label"] == "Dailies":
            return session["id"]
    return api.create_entity_list(project, "version", "Dailies", list_type="review-session")


def clean() -> None:
    for project in PROJECTS:
        if api.get_project(project):
            api.delete_project(project)
    for artist in existing_users().intersection([*ARTISTS, OBSERVER]):
        api.delete_user(artist)
    print("Simulated projects and users deleted")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    parser.add_argument("command", choices=["seed", "run", "clean"])
    parser.add_argument("--interval", type=float, default=4, help="average seconds between publishes")
    args = parser.parse_args()

    if args.command == "run":
        try:
            run(args.interval)
        except KeyboardInterrupt:
            pass
    else:
        {"seed": seed, "clean": clean}[args.command]()
