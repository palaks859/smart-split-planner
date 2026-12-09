from datetime import datetime
from typing import Literal, Optional
from pydantic import BaseModel, Field

ModeType = Literal["train", "flight", "bus", "road_drop"]
FreshnessType = Literal["live", "cached", "scheduled", "estimated"]
CoverageType = Literal["Full", "Partial", "Map only"]
RiskTagType = Literal["CNF", "RAC", "WL", "TIGHT_CONNECTION", "UNPROTECTED_TRANSFER", "ESTIMATED_LAST_MILE"]


class Leg(BaseModel):
    leg_id: str
    mode: ModeType
    operator: str
    service_number: str
    origin_code: str
    origin_city: str
    dest_code: str
    dest_city: str
    departure_ist: datetime
    arrival_ist: datetime
    duration_mins: int
    fare_inr: int
    travel_class: Optional[str] = None
    quota: Optional[str] = None
    seat_status: Optional[str] = None
    bus_operator_type: Optional[str] = None
    freshness: FreshnessType
    freshness_label: str
    observed_at_ist: datetime
    risk_tags: list[RiskTagType] = Field(default_factory=list)
    booking_url: str


class Layover(BaseModel):
    hub_city: str
    hub_code: str
    wait_mins: int
    min_required_mins: int
    is_safe: bool
    protection_warning: str = "Separate tickets: no delay protection if previous leg is late."


class DropPointInfo(BaseModel):
    drop_hub_city: str
    drop_hub_code: str
    destination_place: str
    road_distance_km: float
    estimated_drive_mins: int
    estimated_fare_inr: int
    disclaimer: str = "Confirm local cab, auto, or shared jeep fare on arrival."


class Journey(BaseModel):
    journey_id: str
    legs: list[Leg]
    layovers: list[Layover] = Field(default_factory=list)
    drop_point: Optional[DropPointInfo] = None
    total_fare_inr: int
    total_duration_mins: int
    risk_penalty_inr: int
    weighted_cost_score: float
    match_score_pct: int
    is_split: bool
    coverage_tag: CoverageType
