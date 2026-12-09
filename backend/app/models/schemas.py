from datetime import datetime
from enum import Enum
from typing import Optional
from pydantic import BaseModel, Field


class TransportMode(str, Enum):
    TRAIN = "train"
    FLIGHT = "flight"
    BUS = "bus"


class FreshnessBadge(str, Enum):
    LIVE = "Live"
    CACHED = "Cached"
    SCHEDULED = "Scheduled"
    ESTIMATED = "Estimated"


class SeatStatus(str, Enum):
    CONFIRMED = "CNF"
    RAC = "RAC"
    WAITLIST = "WL"
    AVAILABLE = "AVL"
    UNKNOWN = "UNKNOWN"


class Leg(BaseModel):
    leg_id: str
    mode: TransportMode
    operator: str
    service_number: str
    origin_city: str
    origin_code: str
    destination_city: str
    destination_code: str
    departure_ist: datetime
    arrival_ist: datetime
    duration_minutes: int
    fare_inr: float
    travel_class: Optional[str] = None
    quota: Optional[str] = "GN"
    seat_status: SeatStatus = SeatStatus.UNKNOWN
    waitlist_number: Optional[int] = None
    freshness: FreshnessBadge
    last_updated_ist: datetime
    source_name: str
    booking_url: str


class ConnectionWarning(BaseModel):
    from_leg_id: str
    to_leg_id: str
    layover_minutes: int
    required_buffer_minutes: int
    is_tight: bool
    warning_text: str


class Journey(BaseModel):
    journey_id: str
    legs: list[Leg]
    connections: list[ConnectionWarning] = Field(default_factory=list)
    total_fare_inr: float
    total_duration_minutes: int
    risk_penalty_inr: float
    composite_score: float
    category_tags: list[str] = Field(default_factory=list)