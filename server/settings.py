from ayon_server.settings import BaseSettingsModel, SettingsField
from ayon_server.settings.enum import task_types_enum


class VillageSettings(BaseSettingsModel):
    """How the studio's pipeline shows in the village."""

    ingest_task_types: list[str] = SettingsField(
        default_factory=lambda: ["Edit"],
        title="Ingest task types",
        description="A version published from a task of one of these types "
        "arrives by parachute.",
        enum_resolver=task_types_enum,
    )
    delivered_statuses: list[str] = SettingsField(
        default_factory=lambda: ["Delivered"],
        title="Delivered statuses",
        description="A version set to one of these statuses leaves by canoe. "
        "Type the names exactly as they are in the project.",
    )
    sent_back_statuses: list[str] = SettingsField(
        default_factory=lambda: ["Retake", "Changes requested", "Rejected"],
        title="Sent back statuses",
        description="A version set to one of these statuses goes back to the "
        "building it came from. Type the names exactly as they are in the "
        "project.",
    )
    farm_machines: str = SettingsField(
        "",
        title="Render farm machines",
        description="Regular expression matching the names of the render farm "
        "machines, for example ^render. A version published from one of them "
        "arrives as a golden present from the mill. Leave empty if there is no farm.",
    )
    end_of_day: int = SettingsField(
        18,
        title="End of the working day",
        description="At this hour, a village left open shows the card of the day, once. "
        "24 never shows it.",
        ge=1,
        le=24,
    )
