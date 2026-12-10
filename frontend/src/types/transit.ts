export type ModeType = "train" | "flight" | "bus" | "road_drop";
export type FreshnessType = "live" | "cached" | "scheduled" | "estimated";
export type CoverageType = "Full" | "Partial" | "Map only";
export type RiskTagType =
  | "CNF"
  | "RAC"
  | "WL"
  | "TIGHT_CONNECTION"
  | "UNPROTECTED_TRANSFER"
  | "ESTIMATED_LAST_MILE";

export interface Leg {
  leg_id: string;
  mode: ModeType;
  operator: string;
  service_number: string;
  origin_code: string;
  origin_city: string;
  dest_code: string;
  dest_city: string;
  departure_ist: string;
  arrival_ist: string;
  duration_mins: number;
  fare_inr: number;
  travel_class: string | null;
  quota: string | null;
  seat_status: string | null;
  bus_operator_type: string | null;
  freshness: FreshnessType;
  freshness_label: string;
  observed_at_ist: string;
  risk_tags: RiskTagType[];
  booking_url: string;
}

export interface Layover {
  hub_city: string;
  hub_code: string;
  wait_mins: number;
  min_required_mins: number;
  is_safe: boolean;
  protection_warning: string;
}

export interface DropPointInfo {
  drop_hub_city: string;
  drop_hub_code: string;
  destination_place: string;
  road_distance_km: number;
  estimated_drive_mins: number;
  estimated_fare_inr: number;
  disclaimer: string;
}

export interface Journey {
  journey_id: string;
  legs: Leg[];
  layovers: Layover[];
  drop_point: DropPointInfo | null;
  total_fare_inr: number;
  total_duration_mins: number;
  risk_penalty_inr: number;
  weighted_cost_score: number;
  match_score_pct: number;
  is_split: boolean;
  coverage_tag: CoverageType;
}

export interface PlaceSuggestion {
  place_id: string;
  name: string;
  state: string;
  place_type: string;
  coverage: string;
  codes: string[];
}

export interface SearchRequest {
  origin: string;
  destination: string;
  travel_date: string;
  value_of_hour_inr: number;
  max_transfers?: number;
}

export interface SearchResponse {
  origin: string;
  destination: string;
  travel_date: string;
  value_of_hour_inr: number;
  best_route: Journey | null;
  all_options: Journey[];
  trains: Journey[];
  flights: Journey[];
  buses: Journey[];
  split_journeys: Journey[];
  disclaimer: string;
}

export interface SavedRoute {
  route_id: string;
  user_id: string;
  origin: string;
  destination: string;
  travel_date: string;
  value_of_hour_inr: number;
  label?: string | null;
  best_fare_inr?: number | null;
  best_duration_mins?: number | null;
  created_at?: string;
}
