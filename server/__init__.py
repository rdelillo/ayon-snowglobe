from typing import ClassVar

from ayon_server.addons import BaseServerAddon

from .settings import SnowGlobeSettings


class SnowGlobeAddon(BaseServerAddon):
    settings_model = SnowGlobeSettings
    # A tab of each project, at /projects/<project>/addon/snowglobe: the snow globe of that project.
    # AYON shows its own folder tree beside it: the folders picked there narrow the snowglobe.
    frontend_scopes: ClassVar[dict] = {"project": {"sidebar": "hierarchy"}}
