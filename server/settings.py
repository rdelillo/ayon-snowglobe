from ayon_server.settings import BaseSettingsModel, SettingsField


class VillageSettings(BaseSettingsModel):
    """How the studio's pipeline shows in the village."""

    ingest_task_types: list[str] = SettingsField(
        default_factory=lambda: ["Ingest", "Edit"],
        title="Ingest task types",
        description="A version published from a task of one of these types "
        "arrives by parachute.",
    )
    delivered_statuses: list[str] = SettingsField(
        default_factory=lambda: ["Delivered"],
        title="Delivered statuses",
        description="A version set to one of these statuses leaves by boat.",
    )
    farm_machines: str = SettingsField(
        "",
        title="Render farm machines",
        description="Regular expression matching the names of the render farm "
        "machines, for example ^render. A version published from one of them "
        "arrives as a harvest. Leave empty if there is no farm.",
    )
