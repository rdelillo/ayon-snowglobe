from typing import ClassVar

from ayon_server.addons import BaseServerAddon

from .settings import VillageSettings


class VillageAddon(BaseServerAddon):
    settings_model = VillageSettings
    # A studio-level page, visible to every user, at /dashboard/addon/village.
    frontend_scopes: ClassVar[dict] = {"dashboard": {}}
