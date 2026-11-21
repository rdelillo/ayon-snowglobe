from typing import ClassVar

from ayon_server.addons import BaseServerAddon

from .settings import VillageSettings


class VillageAddon(BaseServerAddon):
    settings_model = VillageSettings
    # A tab of each project, at /projects/<project>/addon/village: the village of that project.
    frontend_scopes: ClassVar[dict] = {"project": {}}
