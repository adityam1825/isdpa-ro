"""
Eight-Action Autonomous Decision Engine for ISDPA-RO.

Actions (in preference order per priority tier):
  1. PROCESS    — full processing, consumes compute + battery
  2. COMPRESS   — reduce data size, consumes compute + battery
  3. STORE      — retain in storage for later transmission
  4. TRANSMIT   — downlink during active contact window
  5. DEFER      — hold for re-evaluation next tick
  6. DOWNGRADE  — reduce mission value/urgency, free priority slot
  7. SUMMARIZE  — generate compact summary record, discard original
  8. DISCARD    — remove from active retention, release resources

Decision logic:
  - For each pending item, evaluate all applicable actions in order.
  - Each action is checked against hard resource constraints first.
  - The first feasible action in the item's preferred chain is executed.
  - Every rejected alternative is recorded with the exact constraint.
  - The fallback chain and explanation are stored for explainability.

Fallback rules are deterministic and configurable.
Priority score influences preference ordering but never bypasses resource limits.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import List, Dict, Optional, Any, Tuple
import math

from simulation.resource_manager import ResourceManager, ResourceViolation


# ---------------------------------------------------------------------------
# Action constants
# ---------------------------------------------------------------------------

ACTION_PROCESS   = "process"
ACTION_COMPRESS  = "compress"
ACTION_STORE     = "store"
ACTION_TRANSMIT  = "transmit"
ACTION_DEFER     = "defer"
ACTION_DOWNGRADE = "downgrade"
ACTION_SUMMARIZE = "summarize"
ACTION_DISCARD   = "discard"

ALL_ACTIONS = [
    ACTION_PROCESS, ACTION_COMPRESS, ACTION_STORE, ACTION_TRANSMIT,
    ACTION_DEFER, ACTION_DOWNGRADE, ACTION_SUMMARIZE, ACTION_DISCARD,
]

# ---------------------------------------------------------------------------
# Fallback chains — ordered list of actions to try for each priority tier.
# The first feasible action wins.  DEFER and DISCARD are always last-resort.
# ---------------------------------------------------------------------------

FALLBACK_CHAINS: Dict[str, List[str]] = {
    "critical": [
        ACTION_PROCESS,
        ACTION_TRANSMIT,
        ACTION_COMPRESS,
        ACTION_STORE,
        ACTION_SUMMARIZE,
        ACTION_DEFER,
        ACTION_DOWNGRADE,
        ACTION_DISCARD,
    ],
    "high": [
        ACTION_PROCESS,
        ACTION_COMPRESS,
        ACTION_TRANSMIT,
        ACTION_STORE,
        ACTION_SUMMARIZE,
        ACTION_DEFER,
        ACTION_DOWNGRADE,
        ACTION_DISCARD,
    ],
    "medium": [
        ACTION_COMPRESS,
        ACTION_STORE,
        ACTION_PROCESS,
        ACTION_TRANSMIT,
        ACTION_SUMMARIZE,
        ACTION_DEFER,
        ACTION_DOWNGRADE,
        ACTION_DISCARD,
    ],
    "low": [
        ACTION_STORE,
        ACTION_DEFER,
        ACTION_COMPRESS,
        ACTION_SUMMARIZE,
        ACTION_DOWNGRADE,
        ACTION_DISCARD,
        ACTION_PROCESS,
        ACTION_TRANSMIT,
    ],
}

# Under emergency conditions, force TRANSMIT high in the chain
EMERGENCY_CHAIN: List[str] = [
    ACTION_TRANSMIT,
    ACTION_PROCESS,
    ACTION_COMPRESS,
    ACTION_STORE,
    ACTION_SUMMARIZE,
    ACTION_DEFER,
    ACTION_DISCARD,
]

# When deadline is imminent (< 3 ticks), try to act immediately
DEADLINE_IMMINENT_CHAIN: List[str] = [
    ACTION_TRANSMIT,
    ACTION_PROCESS,
    ACTION_COMPRESS,
    ACTION_SUMMARIZE,
    ACTION_DISCARD,
    ACTION_DEFER,
]

# Storage pressure chain — avoid storing, prefer compress/summarize/transmit
STORAGE_PRESSURE_CHAIN: List[str] = [
    ACTION_TRANSMIT,
    ACTION_COMPRESS,
    ACTION_PROCESS,
    ACTION_SUMMARIZE,
    ACTION_DEFER,
    ACTION_DOWNGRADE,
    ACTION_DISCARD,
]


# ---------------------------------------------------------------------------
# Decision result
# ---------------------------------------------------------------------------

@dataclass
class DecisionResult:
    data_id: str
    tick: int
    sim_time: float
    priority_score: float
    priority_category: str

    selected_action: str
    action_feasible: bool
    action_result: str            # success | rejected | error
    execution_details: Dict[str, Any] = field(default_factory=dict)

    # Contributions
    contribution_mission_value: float = 0.0
    contribution_urgency: float = 0.0
    contribution_freshness: float = 0.0
    contribution_event_relevance: float = 0.0
    contribution_resource_cost: float = 0.0

    # Resource context at decision time
    storage_used_mb: float = 0.0
    battery_current_wh: float = 0.0
    compute_load_pct: float = 0.0
    contact_active: bool = False

    # Fallback info
    rejected_actions: List[Dict[str, str]] = field(default_factory=list)
    fallback_chain: List[str] = field(default_factory=list)

    # Explanation
    decision_explanation: str = ""
    triggered_by: Optional[str] = None
    is_replanned: bool = False

    def to_dict(self) -> Dict[str, Any]:
        return self.__dict__.copy()


# ---------------------------------------------------------------------------
# Decision Engine
# ---------------------------------------------------------------------------

class DecisionEngine:
    """
    Evaluates each data item and selects the best feasible action from its
    configured fallback chain.  All eight actions have real resource effects
    via the ResourceManager.
    """

    def __init__(self, resource_manager: ResourceManager, explainability_engine=None):
        self._rm = resource_manager
        self._explainer = explainability_engine

    # ------------------------------------------------------------------
    # Main entry point
    # ------------------------------------------------------------------

    def decide(
        self,
        item,
        tick: int,
        sim_time: float,
        contact_active: bool = False,
        storage_pressure: bool = False,
        emergency_active: bool = False,
        deadline_imminent: bool = False,
        triggered_by: Optional[str] = None,
        is_replanned: bool = False,
    ) -> DecisionResult:
        """
        Evaluate a single data item and return a DecisionResult.
        The item's status and resource state are mutated on success.
        """
        # Choose the appropriate fallback chain
        chain = self._select_chain(
            item,
            storage_pressure=storage_pressure,
            emergency_active=emergency_active,
            deadline_imminent=deadline_imminent,
        )

        rejected_actions: List[Dict[str, str]] = []
        resource_snap = self._rm.snapshot()
        exec_details: Dict[str, Any] = {}
        selected_action = ACTION_DEFER
        action_result = "deferred_fallback"

        for action in chain:
            feasible, reasons = self._check_action_feasibility(item, action, contact_active)
            if feasible:
                # Execute the action — may raise ResourceViolation (shouldn't since we checked)
                try:
                    exec_details = self._execute_action(item, action)
                    selected_action = action
                    action_result = "success"
                    break
                except ResourceViolation as e:
                    rejected_actions.append({"action": action, "reason": str(e)})
            else:
                for r in reasons:
                    rejected_actions.append({"action": r.action, "reason": r.reason})

        # Build result
        result = DecisionResult(
            data_id=item.data_id,
            tick=tick,
            sim_time=sim_time,
            priority_score=item.priority_score,
            priority_category=item.priority_category,
            selected_action=selected_action,
            action_feasible=(action_result == "success"),
            action_result=action_result,
            execution_details=exec_details,
            contribution_mission_value=item.contribution_mission_value,
            contribution_urgency=item.contribution_urgency,
            contribution_freshness=item.contribution_freshness,
            contribution_event_relevance=item.contribution_event_relevance,
            contribution_resource_cost=item.contribution_resource_cost,
            storage_used_mb=resource_snap.get("storage_used_mb", 0.0),
            battery_current_wh=resource_snap.get("battery_current_wh", 0.0),
            compute_load_pct=resource_snap.get("compute_load_pct", 0.0),
            contact_active=contact_active,
            rejected_actions=rejected_actions,
            fallback_chain=chain,
            triggered_by=triggered_by,
            is_replanned=is_replanned,
        )

        # Generate explanation
        result.decision_explanation = self._generate_explanation(
            item, result, storage_pressure, emergency_active, deadline_imminent
        )

        return result

    # ------------------------------------------------------------------
    # Chain selection
    # ------------------------------------------------------------------

    def _select_chain(
        self,
        item,
        storage_pressure: bool,
        emergency_active: bool,
        deadline_imminent: bool,
    ) -> List[str]:
        """Return the ordered action chain based on context."""
        if emergency_active and item.is_emergency_related:
            return EMERGENCY_CHAIN
        if deadline_imminent and item.deadline_tick is not None:
            return DEADLINE_IMMINENT_CHAIN
        if storage_pressure:
            return STORAGE_PRESSURE_CHAIN
        return FALLBACK_CHAINS.get(item.priority_category, FALLBACK_CHAINS["low"])

    # ------------------------------------------------------------------
    # Feasibility check (non-mutating)
    # ------------------------------------------------------------------

    def _check_action_feasibility(
        self,
        item,
        action: str,
        contact_active: bool,
    ) -> Tuple[bool, list]:
        """Return (feasible, list_of_RejectedAction)."""
        rm = self._rm
        if action == ACTION_PROCESS:
            return rm.can_process(item)
        elif action == ACTION_COMPRESS:
            return rm.can_compress(item)
        elif action == ACTION_STORE:
            return rm.can_store(item)
        elif action == ACTION_TRANSMIT:
            if not contact_active:
                from simulation.resource_manager import RejectedAction
                return False, [RejectedAction(
                    ACTION_TRANSMIT, "downlink",
                    "No active ground-station contact window"
                )]
            return rm.can_transmit(item)
        elif action == ACTION_DEFER:
            return True, []   # defer is always feasible
        elif action == ACTION_DOWNGRADE:
            return True, []   # downgrade is always feasible
        elif action == ACTION_SUMMARIZE:
            return rm.can_summarize(item)
        elif action == ACTION_DISCARD:
            return True, []   # discard is always feasible
        return False, []

    # ------------------------------------------------------------------
    # Execution (mutating)
    # ------------------------------------------------------------------

    def _execute_action(self, item, action: str) -> Dict[str, Any]:
        rm = self._rm
        if action == ACTION_PROCESS:
            details = rm.execute_process(item)
            item.status = "processed"
        elif action == ACTION_COMPRESS:
            details = rm.execute_compress(item)
            # Update item size to compressed size
            item.data_size_mb = round(item.data_size_mb * item.compression_ratio, 3)
            item.status = "compressed"
        elif action == ACTION_STORE:
            details = rm.execute_store(item)
            item.status = "stored"
        elif action == ACTION_TRANSMIT:
            details = rm.execute_transmit(item)
            item.status = "transmitted"
        elif action == ACTION_DEFER:
            details = rm.execute_defer(item)
            item.status = "deferred"
        elif action == ACTION_DOWNGRADE:
            details = rm.execute_downgrade(item)
            item.mission_value   = round(item.mission_value   * 0.70, 4)
            item.urgency         = round(item.urgency         * 0.70, 4)
            item.priority_score  = round(item.priority_score  * 0.70, 6)
            item.status = "downgraded"
        elif action == ACTION_SUMMARIZE:
            details = rm.execute_summarize(item)
            item.status = "summarized"
        elif action == ACTION_DISCARD:
            details = rm.execute_discard(item)
            item.status = "discarded"
        else:
            details = {}
        return details

    # ------------------------------------------------------------------
    # Explanation generation
    # ------------------------------------------------------------------

    def _generate_explanation(
        self,
        item,
        result: DecisionResult,
        storage_pressure: bool,
        emergency_active: bool,
        deadline_imminent: bool,
    ) -> str:
        parts: List[str] = []
        action = result.selected_action.upper()
        cat = item.priority_category.upper()
        score = f"{item.priority_score:.3f}"

        # Opening sentence
        parts.append(
            f"{action} was selected for data item {item.data_id} "
            f"(category: {item.category.replace('_', ' ')}, "
            f"priority: {cat}, score: {score})."
        )

        # Factor-driven reasoning
        factors = []
        if item.contribution_mission_value >= 0.20:
            factors.append(f"high mission value contribution ({item.contribution_mission_value:.3f})")
        if item.contribution_urgency >= 0.15:
            factors.append(f"elevated urgency ({item.contribution_urgency:.3f})")
        if item.contribution_freshness < 0.05:
            factors.append(f"degraded freshness ({item.contribution_freshness:.3f}) due to age")
        if item.contribution_event_relevance >= 0.10:
            factors.append(f"high event relevance ({item.contribution_event_relevance:.3f})")
        if item.contribution_resource_cost < 0.03:
            factors.append("high resource cost reducing overall priority")
        if factors:
            parts.append("Priority driven by: " + "; ".join(factors) + ".")

        # Contextual conditions
        conditions = []
        if storage_pressure:
            conditions.append("storage pressure was active")
        if emergency_active and item.is_emergency_related:
            conditions.append("an emergency event boosted this item's relevance")
        if deadline_imminent and item.deadline_tick is not None:
            conditions.append("the item's deadline was imminent")
        if result.contact_active:
            conditions.append("an active ground-station contact window was available")
        else:
            conditions.append("no ground-station contact was active")
        if conditions:
            parts.append("Context: " + "; ".join(conditions) + ".")

        # Rejected alternatives
        seen_actions = set()
        reject_lines = []
        for r in result.rejected_actions:
            act = r.get("action", "unknown")
            if act not in seen_actions:
                seen_actions.add(act)
                constraint = r.get("reason", "constraint violated")
                reject_lines.append(f"{act.upper()} was rejected ({constraint})")
        if reject_lines:
            parts.append("Rejected alternatives: " + "; ".join(reject_lines[:4]) + ".")

        # Fallback note
        if result.action_result == "deferred_fallback":
            parts.append(
                "No feasible action was found in the fallback chain; "
                "the item was deferred for re-evaluation at the next tick."
            )

        return " ".join(parts)


# ---------------------------------------------------------------------------
# Batch decision evaluator (used by simulation runner)
# ---------------------------------------------------------------------------

class BatchDecisionEvaluator:
    """
    Processes a list of pending items in priority order, calling
    DecisionEngine.decide() for each one.
    """

    def __init__(self, decision_engine: DecisionEngine):
        self._de = decision_engine

    def process_batch(
        self,
        pending_items: list,
        tick: int,
        sim_time: float,
        contact_active: bool,
        storage_pressure: bool,
        battery_low: bool,
        active_emergency_ids: set,
        ticks_to_deadline_map: Dict[str, int],
        triggered_by: Optional[str] = None,
        is_replanned: bool = False,
        max_items_per_tick: int = 10,
    ) -> List[DecisionResult]:
        """
        Process up to max_items_per_tick items per tick.
        Items are sorted by priority (highest first) before evaluation.
        """
        # Sort by priority score descending
        sorted_items = sorted(
            [i for i in pending_items if i.status == "pending"],
            key=lambda x: x.priority_score,
            reverse=True,
        )

        results: List[DecisionResult] = []
        processed_count = 0

        for item in sorted_items:
            if processed_count >= max_items_per_tick:
                break

            emergency_active = item.data_id in active_emergency_ids or item.is_emergency_related
            ticks_left = ticks_to_deadline_map.get(item.data_id)
            deadline_imminent = (ticks_left is not None and ticks_left <= 3)

            result = self._de.decide(
                item=item,
                tick=tick,
                sim_time=sim_time,
                contact_active=contact_active,
                storage_pressure=storage_pressure,
                emergency_active=emergency_active,
                deadline_imminent=deadline_imminent,
                triggered_by=triggered_by,
                is_replanned=is_replanned,
            )
            results.append(result)
            processed_count += 1

        return results
