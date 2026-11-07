from typing import ClassVar

from ayon_server.addons import BaseServerAddon


class VillageAddon(BaseServerAddon):
    # A studio-level page, visible to every user, at /dashboard/addon/village.
    frontend_scopes: ClassVar[dict] = {"dashboard": {}}
