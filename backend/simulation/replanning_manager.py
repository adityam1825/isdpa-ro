"""
Seven-Trigger Dynamic Replanning Manager for ISDPA-RO.

Triggers:
  1. emergency_arrival   — new emergency event detected
  2. storage_pressure    — storage utilisation approaching critical level
  3. battery_decline     — battery level approaching safety reserve
  4. contact_change      — contact window opened or closed unexpectedly
  5. backlog_surge       — pending item count exceeds threshold
  6. deadline_approach   — item deadline within configured window
  7. operator_request    — manual operator-initiated replanning

Replanning rules:
  - Only pending/deferred items are eligible for replanning.
  - Completed actions are immutable and preserved.
  - Re-scoring uses the current tick so freshness decay is accounted for.
  - The replanning record captures previous vs. new decisions for auditability.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import List, Dict, Optional, Any


TRIGGER_TYPES = [
    "emergency_arrival",
    "storage_pressure",
    "battery_decline",
    "contact_change",
    "backlog_surge",
    "deadline_approach",
    "operator_request",
]

COMPLETED_STATUSES = {
    "processed", "compressed", "transmitted", "summarized",
    "discarded", "expired",
}


@dataclass
class ReplanningResult:
    trigger_type: str
    tick: int
    sim_time: float
    trigger_description: str
    affected_items: List[str]
    previous_decisions: Dict[str, str]
    new_decisions: Dict[str, str]
    changes_made: int
    priority_adjustments: Dict[str, float] = field(default_factory=dict)


class ReplanningManager:
    """
    Evaluates replanning triggers and returns a ReplanningResult
    describing which pending items had their action preferences updated.

    This is a pure-logic class with no database dependencies.
    The simulation runner persists results via ReplanningRecord.
    """

    # Thresholds
    STORAGE_PRESSURE_THRESHOLD = 70.0  # utilisation %
    BATTERY_LOW_THRESHOLD = 25.0       # level %
    BACKLOG_THRESHOLD = 30             # pending items
    DEADLINE_WINDOW_TICKS = 5          # ticks until deadline counts as "imminent"

    def check_and_replan(
        self,
        tick: int,
        sim_time: float,
        pending_items: list,
        resource_manager,
        priority_engine,
        new_emergency_events: List = None,
        contact_just_opened: bool = False,
        contact_just_closed: bool = False,
        operator_requested: bool = False,
        emergency_boost_map: Dict[str, float] = None,
    ) -> Optional[ReplanningResult]:
        """
        Evaluate all triggers.  Return a ReplanningResult if any trigger fires,
        otherwise return None.
        """
        if emergency_boost_map is None:
            emergency_boost_map = {}

        trigger = self._identify_trigger(
            tick=tick,
            pending_items=pending_items,
            resource_manager=resource_manager,
            new_emergency_events=new_emergency_events or [],
            contact_just_opened=contact_just_opened,
            contact_just_closed=contact_just_closed,
            operator_requested=operator_requested,
        )
        if trigger is None:
            return None

        return self._execute_replan(
            trigger=trigger,
            tick=tick,
            sim_time=sim_time,
            pending_items=pending_items,
            resource_manager=resource_manager,
            priority_engine=priority_engine,
            emergency_boost_map=emergency_boost_map,
        )

    # ------------------------------------------------------------------
    # Trigger identification
    # ------------------------------------------------------------------

    def _identify_trigger(
        self,
        tick: int,
        pending_items: list,
        resource_manager,
        new_emergency_events: List,
        contact_just_opened: bool,
        contact_just_closed: bool,
        operator_requested: bool,
    ) -> Optional[str]:
        # Priority order: emergency > deadline > contact > storage > battery > backlog > operator
        if new_emergency_events:
            return "emergency_arrival"

        # Deadline approach
        for item in pending_items:
            if item.status not in COMPLETED_STATUSES:
                if item.deadline_tick is not None:
                    ticks_left = item.deadline_tick - tick
                    if 0 < ticks_left <= self.DEADLINE_WINDOW_TICKS:
                        return "deadline_approach"

        if contact_just_opened or contact_just_closed:
            return "contact_change"

        storage_pct = resource_manager.storage.utilization_pct
        if storage_pct >= self.STORAGE_PRESSURE_THRESHOLD:
            return "storage_pressure"

        battery_pct = resource_manager.battery.level_pct
        if battery_pct <= self.BATTERY_LOW_THRESHOLD:
            return "battery_decline"

        pending_count = sum(1 for i in pending_items if i.status not in COMPLETED_STATUSES)
        if pending_count >= self.BACKLOG_THRESHOLD:
            return "backlog_surge"

        if operator_requested:
            return "operator_request"

        return None

    # ------------------------------------------------------------------
    # Replanning execution
    # ------------------------------------------------------------------

    def _execute_replan(
        self,
        trigger: str,
        tick: int,
        sim_time: float,
        pending_items: list,
        resource_manager,
        priority_engine,
        emergency_boost_map: Dict[str, float],
    ) -> ReplanningResult:
        """
        Re-score all eligible pending items using current tick.
        Returns the diff between previous and new priority categories.
        """
        eligible = [i for i in pending_items if i.status not in COMPLETED_STATUSES]
        previous_decisions: Dict[str, str] = {
            i.data_id: i.priority_category for i in eligible
        }

        # Apply trigger-specific adjustments before re-scoring
        if trigger == "emergency_arrival":
            for item in eligible:
                if item.is_emergency_related:
                    boost = emergency_boost_map.get(item.data_id, 0.25)
                    priority_engine.score_item(item, tick, emergency_boost=boost)
                else:
                    priority_engine.score_item(item, tick)
        elif trigger == "storage_pressure":
            # Temporarily increase resource-cost weight awareness
            for item in eligible:
                priority_engine.score_item(item, tick)
                # Penalise large items to encourage compress/transmit preference
                if item.data_size_mb > 50:
                    item.priority_score = round(item.priority_score * 0.90, 6)
        elif trigger == "battery_decline":
            for item in eligible:
                priority_engine.score_item(item, tick)
                # Penalise energy-expensive items
                if item.energy_cost_wh > 0.5:
                    item.priority_score = round(item.priority_score * 0.85, 6)
        elif trigger == "deadline_approach":
            for item in eligible:
                if item.deadline_tick is not None:
                    ticks_left = item.deadline_tick - tick
                    if ticks_left <= self.DEADLINE_WINDOW_TICKS:
                        # Boost urgency contribution
                        priority_engine.score_item(item, tick, emergency_boost=0.1)
                    else:
                        priority_engine.score_item(item, tick)
                else:
                    priority_engine.score_item(item, tick)
        else:
            for item in eligible:
                boost = emergency_boost_map.get(item.data_id, 0.0)
                priority_engine.score_item(item, tick, emergency_boost=boost)

        # Re-categorise
        for item in eligible:
            from simulation.priority_engine import _categorise
            item.priority_category = _categorise(item.priority_score)

        new_decisions: Dict[str, str] = {
            i.data_id: i.priority_category for i in eligible
        }

        changes = sum(
            1 for did, old_cat in previous_decisions.items()
            if new_decisions.get(did) != old_cat
        )

        affected_ids = [i.data_id for i in eligible]
        priority_adjustments = {
            did: new_decisions.get(did, "")
            for did in affected_ids
            if previous_decisions.get(did) != new_decisions.get(did)
        }

        return ReplanningResult(
            trigger_type=trigger,
            tick=tick,
            sim_time=sim_time,
            trigger_description=_trigger_description(trigger, resource_manager),
            affected_items=affected_ids,
            previous_decisions=previous_decisions,
            new_decisions=new_decisions,
            changes_made=changes,
            priority_adjustments=priority_adjustments,
        )


def _trigger_description(trigger: str, rm) -> str:
    if trigger == "emergency_arrival":
        return "Emergency event detected. Priority overrides applied to related items."
    if trigger == "storage_pressure":
        return f"Storage at {rm.storage.utilization_pct:.1f}%. Preferring compress/transmit/summarize."
    if trigger == "battery_decline":
        return f"Battery at {rm.battery.level_pct:.1f}%. Deprioritising energy-intensive actions."
    if trigger == "battery_decline":
        return f"Battery at {rm.battery.level_pct:.1f}%. Deprioritising energy-intensive actions."
    if trigger == "contact_change":
        return "Ground-station contact status changed. Transmission schedule updated."
    if trigger == "backlog_surge":
        pending = sum(1 for i in [])
        return "Pending item backlog exceeded threshold. Burst replanning executed."
    if trigger == "deadline_approach":
        return "Items approaching deadline. Urgency boosted and preferential scheduling applied."
    if trigger == "operator_request":
        return "Operator-initiated replanning. All pending items re-evaluated."
    return f"Replanning trigger: {trigger}"
