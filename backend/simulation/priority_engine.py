"""
Five-Factor Priority Engine for ISDPA-RO.

Computes a weighted priority score in [0, 1] for each data item.

Factors (all normalised to [0, 1]):
  1. Mission Value    — intrinsic importance to the mission
  2. Urgency          — time-sensitivity of the data
  3. Freshness        — how recently the data was generated (decays with age)
  4. Event Relevance  — link to an active emergency/operational event
  5. Resource Cost    — inverted cost (high cost → lower contribution)

Score = Σ weight_i × factor_i   where Σ weight_i = 1.0

Priority categories (configurable thresholds):
  critical : score ≥ 0.75
  high     : 0.50 ≤ score < 0.75
  medium   : 0.25 ≤ score < 0.50
  low      : score < 0.25
"""
from dataclasses import dataclass
from typing import Dict, Any

from simulation.data_generator import SyntheticDataItem


# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------

@dataclass
class PriorityWeights:
    mission_value: float   = 0.30
    urgency: float         = 0.25
    freshness: float       = 0.20
    event_relevance: float = 0.15
    resource_cost: float   = 0.10   # weight applied to (1 - normalised_cost)

    def validate(self) -> bool:
        total = (self.mission_value + self.urgency + self.freshness +
                 self.event_relevance + self.resource_cost)
        return abs(total - 1.0) < 0.01

    @classmethod
    def from_dict(cls, d: Dict[str, float]) -> "PriorityWeights":
        return cls(
            mission_value=d.get("weight_mission_value", 0.30),
            urgency=d.get("weight_urgency", 0.25),
            freshness=d.get("weight_freshness", 0.20),
            event_relevance=d.get("weight_event_relevance", 0.15),
            resource_cost=d.get("weight_resource_cost", 0.10),
        )


PRIORITY_THRESHOLDS = {
    "critical": 0.75,
    "high":     0.50,
    "medium":   0.25,
    # below 0.25 → low
}

# Freshness half-life: how many ticks for freshness to drop to 0.5
# Default: 30 ticks (5 minutes at 10s step)
FRESHNESS_HALF_LIFE_TICKS = 30


# ---------------------------------------------------------------------------
# Engine
# ---------------------------------------------------------------------------

class PriorityEngine:
    """
    Stateless scoring engine.  Call score_item() on each data item to
    populate its priority fields.
    """

    def __init__(self, weights: PriorityWeights):
        if not weights.validate():
            raise ValueError("Priority weights must sum to 1.0")
        self._w = weights

    # ------------------------------------------------------------------
    # Public API
    # ------------------------------------------------------------------

    def score_item(
        self,
        item: SyntheticDataItem,
        current_tick: int,
        emergency_boost: float = 0.0,
    ) -> SyntheticDataItem:
        """
        Compute and store priority score and factor contributions.
        Modifies item in-place and returns it.

        Parameters
        ----------
        item            : the data item to score
        current_tick    : simulation tick used to compute freshness decay
        emergency_boost : additional event_relevance boost when an emergency
                          is active (clamped to [0, 1])
        """
        # 1. Mission value — directly normalised [0, 1]
        mv = _clamp01(item.mission_value)

        # 2. Urgency — directly normalised [0, 1]
        urg = _clamp01(item.urgency)

        # 3. Freshness — exponential decay since arrival
        age_ticks = max(0, current_tick - item.arrival_tick)
        fresh = _freshness_decay(age_ticks, FRESHNESS_HALF_LIFE_TICKS)
        item.freshness = round(fresh, 4)

        # 4. Event relevance — boosted when an emergency is active
        er = _clamp01(item.event_relevance + emergency_boost)

        # 5. Resource cost — high cost = low contribution
        #    cost_factor = 1 - normalised_cost  (cheap data scores higher)
        cost_factor = _clamp01(1.0 - item.resource_cost_norm)

        # Weighted contributions
        c_mv  = self._w.mission_value   * mv
        c_urg = self._w.urgency         * urg
        c_fr  = self._w.freshness       * fresh
        c_er  = self._w.event_relevance * er
        c_rc  = self._w.resource_cost   * cost_factor

        score = round(c_mv + c_urg + c_fr + c_er + c_rc, 6)
        score = _clamp01(score)

        # Store contributions on the item
        item.contribution_mission_value  = round(c_mv, 6)
        item.contribution_urgency        = round(c_urg, 6)
        item.contribution_freshness      = round(c_fr, 6)
        item.contribution_event_relevance = round(c_er, 6)
        item.contribution_resource_cost  = round(c_rc, 6)
        item.priority_score              = score
        item.priority_category           = _categorise(score)

        return item

    def score_item_dict(
        self,
        item_dict: Dict[str, Any],
        current_tick: int,
        emergency_boost: float = 0.0,
    ) -> Dict[str, Any]:
        """Score from a plain dict (used in benchmarking simulations)."""
        mv    = _clamp01(item_dict.get("mission_value", 0.0))
        urg   = _clamp01(item_dict.get("urgency", 0.0))
        age   = max(0, current_tick - item_dict.get("arrival_tick", 0))
        fresh = _freshness_decay(age, FRESHNESS_HALF_LIFE_TICKS)
        er    = _clamp01(item_dict.get("event_relevance", 0.0) + emergency_boost)
        rc    = _clamp01(1.0 - item_dict.get("resource_cost_norm", 0.0))

        c_mv  = self._w.mission_value   * mv
        c_urg = self._w.urgency         * urg
        c_fr  = self._w.freshness       * fresh
        c_er  = self._w.event_relevance * er
        c_rc  = self._w.resource_cost   * rc

        score = _clamp01(round(c_mv + c_urg + c_fr + c_er + c_rc, 6))
        item_dict["freshness"]                   = round(fresh, 4)
        item_dict["priority_score"]              = score
        item_dict["priority_category"]           = _categorise(score)
        item_dict["contribution_mission_value"]  = round(c_mv, 6)
        item_dict["contribution_urgency"]        = round(c_urg, 6)
        item_dict["contribution_freshness"]      = round(c_fr, 6)
        item_dict["contribution_event_relevance"] = round(c_er, 6)
        item_dict["contribution_resource_cost"]  = round(c_rc, 6)
        return item_dict

    def recalculate_pending(
        self,
        items: list,
        current_tick: int,
        emergency_boost_map: Dict[str, float] = None,
    ) -> list:
        """
        Re-score all pending items.  Returns the same list sorted by
        descending priority score (highest first).
        """
        if emergency_boost_map is None:
            emergency_boost_map = {}
        for item in items:
            if item.status == "pending":
                boost = emergency_boost_map.get(item.data_id, 0.0)
                self.score_item(item, current_tick, emergency_boost=boost)
        items.sort(key=lambda x: x.priority_score, reverse=True)
        return items

    @staticmethod
    def categorise(score: float) -> str:
        return _categorise(score)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _clamp01(v: float) -> float:
    return max(0.0, min(1.0, v))


def _freshness_decay(age_ticks: int, half_life: int) -> float:
    """Exponential decay: f(t) = 2^(−t/half_life)"""
    if age_ticks <= 0:
        return 1.0
    return 2.0 ** (-age_ticks / half_life)


def _categorise(score: float) -> str:
    if score >= PRIORITY_THRESHOLDS["critical"]:
        return "critical"
    if score >= PRIORITY_THRESHOLDS["high"]:
        return "high"
    if score >= PRIORITY_THRESHOLDS["medium"]:
        return "medium"
    return "low"
