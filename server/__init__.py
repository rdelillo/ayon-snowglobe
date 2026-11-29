from typing import ClassVar

from ayon_server.addons import BaseServerAddon


class SnowGlobeAddon(BaseServerAddon):
    # No settings: the page reads how the pipeline is named from the project itself.
    # A tab of each project, at /projects/<project>/addon/snowglobe: the snow globe of that project.
    # AYON shows its own folder tree beside it: the folders picked there narrow the snowglobe.
    frontend_scopes: ClassVar[dict] = {"project": {"sidebar": "hierarchy"}}
