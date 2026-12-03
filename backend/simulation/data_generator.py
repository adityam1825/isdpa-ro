"""
Synthetic Satellite Data Generator for ISDPA-RO.

Generates a deterministic workload of satellite data items using a fixed
random seed. All randomness flows through a single seeded Random instance
so the same seed always produces the same workload.

Data categories:
  - housekeeping        : routine telemetry, low size, low urgency
  - routine_science     : science observations, medium size/value
  - event_observation   : targeted observations, higher value/urgency
  - emergency_observation: emergency-linked data, high urgency/relevance
"""
import random
from dataclasses import dataclass, field
from typing import List, Dict, Any, Optional


# ---------------------------------------------------------------------------
# Data-item dataclass (pure Python, no SQLAlchemy dependency)
# ---------------------------------------------------------------------------

@dataclass
class SyntheticDataItem:
    data_id: str
    category: str                  # housekeeping | routine_science | event_observation | emergency_observation
    arrival_tick: int
    arrival_time: float            # seconds

    # Physical properties
    data_size_mb: float
    processing_cost: float         # 0-100 compute units
    compression_ratio: float       # compressed_size / original_size  (0-1)
    energy_cost_wh: float          # Wh to process+transmit

    # Raw priority factors (0-1 normalised)
    mission_value: float
    urgency: float
    freshness: float               # starts at 1.0, decays over time
    event_relevance: float
    resource_cost_norm: float      # 0 = cheap, 1 = very expensive

    # Deadline
    deadline_tick: Optional[int] = None
    deadline_time: Optional[float] = None

    # Computed later
    priority_score: float = 0.0
    priority_category: str = "low"

    # Factor contributions (weight × normalised_factor)
    contribution_mission_value: float = 0.0
    contribution_urgency: float = 0.0
    contribution_freshness: float = 0.0
    contribution_event_relevance: float = 0.0
    contribution_resource_cost: float = 0.0

    # Lifecycle
    status: str = "pending"
    is_emergency_related: bool = False
    emergency_event_id: Optional[int] = None

    def to_dict(self) -> Dict[str, Any]:
        return self.__dict__.copy()


# ---------------------------------------------------------------------------
# Contact-window dataclass
# ---------------------------------------------------------------------------

@dataclass
class SyntheticContactWindow:
    contact_id: str
    start_tick: int
    end_tick: int
    start_time: float
    end_time: float
    bandwidth_mbps: float
    total_capacity_mb: float
    ground_station_name: str = "GS-Primary"

    def to_dict(self) -> Dict[str, Any]:
        return self.__dict__.copy()


# ---------------------------------------------------------------------------
# Emergency event schedule dataclass
# ---------------------------------------------------------------------------

@dataclass
class ScheduledEmergencyEvent:
    event_id: str
    event_type: str    # wildfire | severe_weather | flood | subsystem_anomaly
    trigger_tick: int
    trigger_time: float
    severity: str      # low | medium | high | critical
    duration_ticks: int
    affected_area: str
    event_relevance_boost: float   # boost applied to related data items
    description: str


# ---------------------------------------------------------------------------
# Generator
# ---------------------------------------------------------------------------

# Per-category parameters: (size_range_mb, proc_cost_range, energy_range,
#                            mission_value_range, urgency_range,
#                            event_relevance_range, deadline_ticks_range_or_None)
CATEGORY_PARAMS = {
    "housekeeping": {
        "size_range":        (0.1,  2.0),
        "proc_cost_range":   (1.0, 10.0),
        "energy_range":      (0.01, 0.10),
        "mission_value":     (0.05, 0.30),
        "urgency":           (0.05, 0.25),
        "event_relevance":   (0.00, 0.05),
        "deadline_ticks":    None,           # no hard deadline
        "compression_ratio": (0.70, 0.90),
        "weight": 0.40,                      # fraction of total items
    },
    "routine_science": {
        "size_range":        (5.0, 50.0),
        "proc_cost_range":   (10.0, 40.0),
        "energy_range":      (0.10, 0.50),
        "mission_value":     (0.30, 0.65),
        "urgency":           (0.10, 0.40),
        "event_relevance":   (0.00, 0.10),
        "deadline_ticks":    (20, 100),
        "compression_ratio": (0.50, 0.75),
        "weight": 0.35,
    },
    "event_observation": {
        "size_range":        (20.0, 150.0),
        "proc_cost_range":   (20.0, 60.0),
        "energy_range":      (0.20, 1.00),
        "mission_value":     (0.55, 0.85),
        "urgency":           (0.40, 0.75),
        "event_relevance":   (0.30, 0.70),
        "deadline_ticks":    (10, 50),
        "compression_ratio": (0.40, 0.65),
        "weight": 0.17,
    },
    "emergency_observation": {
        "size_range":        (30.0, 200.0),
        "proc_cost_range":   (30.0, 70.0),
        "energy_range":      (0.30, 1.50),
        "mission_value":     (0.70, 1.00),
        "urgency":           (0.70, 1.00),
        "event_relevance":   (0.70, 1.00),
        "deadline_ticks":    (5, 25),
        "compression_ratio": (0.35, 0.60),
        "weight": 0.08,
    },
}

EMERGENCY_TYPES = [
    ("wildfire",          "Active wildfire detected",         (0.60, 1.00)),
    ("severe_weather",    "Severe weather system detected",   (0.40, 0.90)),
    ("flood",             "Flood event detected",             (0.50, 0.90)),
    ("subsystem_anomaly", "Satellite subsystem anomaly",      (0.30, 0.80)),
]

AFFECTED_AREAS = [
    "North Pacific", "South Asia", "Central Europe", "Sub-Saharan Africa",
    "Amazon Basin", "Middle East", "Arctic Region", "Southeast Asia",
    "North America West", "Eastern Mediterranean",
]


class SyntheticDataGenerator:
    """
    Deterministic generator for satellite workload, contact windows and
    emergency events.  All randomness flows through self._rng.
    """

    def __init__(self, config: Dict[str, Any]):
        self._seed = config.get("random_seed", 42)
        self._duration = config.get("duration_seconds", 3600)
        self._step = config.get("time_step_seconds", 10)
        self._total_ticks = self._duration // self._step
        self._bw = config.get("downlink_bandwidth_mbps", 150.0)
        self._rate = config.get("data_generation_rate", 1.0)
        self._emergency_freq = config.get("emergency_frequency", 0.02)
        self._sparse_contacts = config.get("sparse_contacts", False)
        self._rng = random.Random(self._seed)

    # ------------------------------------------------------------------
    # Public entry points
    # ------------------------------------------------------------------

    def generate_workload(self) -> List[SyntheticDataItem]:
        """Return ordered list of data items by arrival tick."""
        items: List[SyntheticDataItem] = []
        item_counter = 0

        # Determine expected items per tick based on rate
        base_rate_per_tick = 0.15 * self._rate   # ~0.15 items/tick at rate=1

        for tick in range(self._total_ticks):
            # Poisson-like: generate 0, 1, or occasionally 2 items
            n = 0
            r = self._rng.random()
            if r < base_rate_per_tick:
                n = 1
            if r < base_rate_per_tick * 0.1:
                n = 2            # burst
            for _ in range(n):
                item = self._generate_item(tick, item_counter)
                items.append(item)
                item_counter += 1

        return items

    def generate_contact_windows(self) -> List[SyntheticContactWindow]:
        """Generate ground-station contact windows for the simulation duration."""
        windows: List[SyntheticContactWindow] = []
        rng = random.Random(self._seed + 1000)   # separate sub-seed

        if self._sparse_contacts:
            # 2-3 contacts for the whole duration
            n_contacts = rng.randint(2, 3)
            gap = self._total_ticks // (n_contacts + 1)
        else:
            # 1 contact per ~600s (~60 ticks at step=10)
            contact_interval_ticks = max(1, 600 // self._step)
            n_contacts = max(1, self._total_ticks // contact_interval_ticks)
            gap = contact_interval_ticks

        for i in range(n_contacts):
            # Start somewhere in the middle of each gap window
            base = i * gap + gap // 3
            jitter = rng.randint(-gap // 6, gap // 6)
            start_tick = max(0, min(base + jitter, self._total_ticks - 10))
            duration_ticks = rng.randint(
                max(2, 60 // self._step),
                max(5, 180 // self._step)
            )
            end_tick = min(start_tick + duration_ticks, self._total_ticks - 1)
            duration_secs = (end_tick - start_tick) * self._step
            bw = self._bw * rng.uniform(0.80, 1.00)
            capacity_mb = bw * duration_secs / 8.0  # Mbps × s / 8 → MB

            windows.append(SyntheticContactWindow(
                contact_id=f"CW-{i+1:03d}",
                start_tick=start_tick,
                end_tick=end_tick,
                start_time=float(start_tick * self._step),
                end_time=float(end_tick * self._step),
                bandwidth_mbps=round(bw, 2),
                total_capacity_mb=round(capacity_mb, 2),
                ground_station_name=rng.choice(["GS-Primary", "GS-Secondary", "GS-Polar"]),
            ))

        return windows

    def generate_emergency_schedule(self) -> List[ScheduledEmergencyEvent]:
        """Generate scheduled emergency events."""
        events: List[ScheduledEmergencyEvent] = []
        rng = random.Random(self._seed + 2000)
        event_counter = 0

        # Probability per tick: emergency_frequency directly controls expected
        # events per 100 ticks. E.g. 0.15 → ~15 events per 100 ticks.
        prob_per_tick = self._emergency_freq / 10.0  # scale so 0.1 ≈ 1 event per 100 ticks
        for tick in range(self._total_ticks):
            if rng.random() < prob_per_tick:
                etype, edesc, sev_range = rng.choice(EMERGENCY_TYPES)
                severity_val = rng.uniform(*sev_range)
                if severity_val >= 0.80:
                    severity = "critical"
                elif severity_val >= 0.60:
                    severity = "high"
                elif severity_val >= 0.35:
                    severity = "medium"
                else:
                    severity = "low"

                duration_ticks = rng.randint(
                    max(2, 30 // self._step),
                    max(5, 300 // self._step)
                )
                boost = rng.uniform(0.20, 0.50)
                event_counter += 1
                events.append(ScheduledEmergencyEvent(
                    event_id=f"EVT-{event_counter:04d}",
                    event_type=etype,
                    trigger_tick=tick,
                    trigger_time=float(tick * self._step),
                    severity=severity,
                    duration_ticks=duration_ticks,
                    affected_area=rng.choice(AFFECTED_AREAS),
                    event_relevance_boost=round(boost, 3),
                    description=f"{edesc} — Severity {severity_val:.2f}",
                ))

        return events

    # ------------------------------------------------------------------
    # Private helpers
    # ------------------------------------------------------------------

    def _pick_category(self) -> str:
        r = self._rng.random()
        cumulative = 0.0
        for cat, params in CATEGORY_PARAMS.items():
            cumulative += params["weight"]
            if r < cumulative:
                return cat
        return "housekeeping"

    def _uniform(self, lo: float, hi: float) -> float:
        return self._rng.uniform(lo, hi)

    def _generate_item(self, tick: int, counter: int) -> SyntheticDataItem:
        cat = self._pick_category()
        p = CATEGORY_PARAMS[cat]
        sim_time = float(tick * self._step)

        size_mb      = round(self._uniform(*p["size_range"]), 3)
        proc_cost    = round(self._uniform(*p["proc_cost_range"]), 3)
        energy_cost  = round(self._uniform(*p["energy_range"]), 4)
        mission_val  = round(self._uniform(*p["mission_value"]), 4)
        urgency      = round(self._uniform(*p["urgency"]), 4)
        ev_rel       = round(self._uniform(*p["event_relevance"]), 4)
        comp_ratio   = round(self._uniform(*p["compression_ratio"]), 3)

        # Resource cost normalised: combines size (storage) + energy
        # max plausible: size=200 MB → 200/200=1, energy=1.5/1.5=1 → avg=1
        resource_cost_norm = round(
            0.6 * min(size_mb / 200.0, 1.0) + 0.4 * min(energy_cost / 1.5, 1.0), 4
        )

        # Deadline
        deadline_tick = None
        deadline_time = None
        if p["deadline_ticks"] is not None:
            lo_d, hi_d = p["deadline_ticks"]
            dt = self._rng.randint(lo_d, hi_d)
            deadline_tick = tick + dt
            deadline_time = sim_time + dt * self._step

        is_emergency = (cat == "emergency_observation")

        return SyntheticDataItem(
            data_id=f"DATA-{counter:05d}",
            category=cat,
            arrival_tick=tick,
            arrival_time=sim_time,
            data_size_mb=size_mb,
            processing_cost=proc_cost,
            compression_ratio=comp_ratio,
            energy_cost_wh=energy_cost,
            mission_value=mission_val,
            urgency=urgency,
            freshness=1.0,
            event_relevance=ev_rel,
            resource_cost_norm=resource_cost_norm,
            deadline_tick=deadline_tick,
            deadline_time=deadline_time,
            is_emergency_related=is_emergency,
        )
