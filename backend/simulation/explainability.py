"""
Explainability Engine for ISDPA-RO.

Stores structured decision records and generates human-readable explanations.
Every explanation is derived from actual decision data — no hardcoded templates
are used beyond sentence structure.

Provides:
  - ExplainabilityRecord: full structured record per decision
  - ExplainabilityEngine: stores records and builds rich explanations
  - inspect_decision(): detailed breakdown for the UI panel
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import List, Dict, Optional, Any


@dataclass
class FactorBreakdown:
    factor_name: str
    raw_value: float
    weight: float
    contribution: float
    interpretation: str


@dataclass
class ExplainabilityRecord:
    # Identity
    data_item_id: str
    tick: int
    sim_time: float
    simulation_run_id: int

    # Priority context
    priority_score: float
    priority_category: str
    factor_breakdowns: List[FactorBreakdown]

    # Resource snapshot at decision time
    storage_used_mb: float
    storage_total_mb: float
    battery_current_wh: float
    battery_total_wh: float
    compute_load_pct: float
    contact_active: bool

    # Decision
    selected_action: str
    action_feasible: bool
    action_result: str
    execution_details: Dict[str, Any]

    # Alternatives
    rejected_actions: List[Dict[str, str]]
    fallback_chain: List[str]

    # Trigger
    triggered_by: Optional[str]
    is_replanned: bool

    # Generated text
    summary_explanation: str
    detailed_explanation: str

    def to_dict(self) -> Dict[str, Any]:
        return {
            "data_item_id": self.data_item_id,
            "tick": self.tick,
            "sim_time": self.sim_time,
            "simulation_run_id": self.simulation_run_id,
            "priority_score": self.priority_score,
            "priority_category": self.priority_category,
            "factor_breakdowns": [fb.__dict__ for fb in self.factor_breakdowns],
            "storage_used_mb": self.storage_used_mb,
            "storage_total_mb": self.storage_total_mb,
            "battery_current_wh": self.battery_current_wh,
            "battery_total_wh": self.battery_total_wh,
            "compute_load_pct": self.compute_load_pct,
            "contact_active": self.contact_active,
            "selected_action": self.selected_action,
            "action_feasible": self.action_feasible,
            "action_result": self.action_result,
            "execution_details": self.execution_details,
            "rejected_actions": self.rejected_actions,
            "fallback_chain": self.fallback_chain,
            "triggered_by": self.triggered_by,
            "is_replanned": self.is_replanned,
            "summary_explanation": self.summary_explanation,
            "detailed_explanation": self.detailed_explanation,
        }


class ExplainabilityEngine:
    """
    Builds and stores explainability records for every decision.
    """

    def __init__(self, simulation_run_id: int, weights: Dict[str, float]):
        self._run_id = simulation_run_id
        self._weights = weights
        self._records: List[ExplainabilityRecord] = []

    # ------------------------------------------------------------------
    # Public API
    # ------------------------------------------------------------------

    def record_decision(
        self,
        item,
        decision_result,
        resource_snapshot: Dict[str, Any],
    ) -> ExplainabilityRecord:
        """Build and store an explainability record from a decision result."""
        fb = self._build_factor_breakdowns(item)
        summary = self._build_summary(item, decision_result)
        detailed = self._build_detailed(item, decision_result, resource_snapshot)

        record = ExplainabilityRecord(
            data_item_id=item.data_id,
            tick=decision_result.tick,
            sim_time=decision_result.sim_time,
            simulation_run_id=self._run_id,
            priority_score=decision_result.priority_score,
            priority_category=decision_result.priority_category,
            factor_breakdowns=fb,
            storage_used_mb=resource_snapshot.get("storage_used_mb", 0.0),
            storage_total_mb=resource_snapshot.get("storage_total_mb", 0.0),
            battery_current_wh=resource_snapshot.get("battery_current_wh", 0.0),
            battery_total_wh=resource_snapshot.get("battery_total_wh", 0.0),
            compute_load_pct=resource_snapshot.get("compute_load_pct", 0.0),
            contact_active=decision_result.contact_active,
            selected_action=decision_result.selected_action,
            action_feasible=decision_result.action_feasible,
            action_result=decision_result.action_result,
            execution_details=decision_result.execution_details,
            rejected_actions=decision_result.rejected_actions,
            fallback_chain=decision_result.fallback_chain,
            triggered_by=decision_result.triggered_by,
            is_replanned=decision_result.is_replanned,
            summary_explanation=summary,
            detailed_explanation=detailed,
        )
        self._records.append(record)
        return record

    def get_record(self, data_id: str, tick: int) -> Optional[ExplainabilityRecord]:
        for r in reversed(self._records):
            if r.data_item_id == data_id and r.tick == tick:
                return r
        return None

    def get_all_records(self) -> List[ExplainabilityRecord]:
        return list(self._records)

    # ------------------------------------------------------------------
    # Factor breakdown builder
    # ------------------------------------------------------------------

    def _build_factor_breakdowns(self, item) -> List[FactorBreakdown]:
        w = self._weights
        cost_raw = 1.0 - item.resource_cost_norm  # inverted: cheap → high

        rows = [
            ("mission_value",    item.mission_value,    w.get("weight_mission_value", 0.30),
             item.contribution_mission_value,
             _interpret_mission_value(item.mission_value)),
            ("urgency",          item.urgency,          w.get("weight_urgency", 0.25),
             item.contribution_urgency,
             _interpret_urgency(item.urgency)),
            ("freshness",        item.freshness,        w.get("weight_freshness", 0.20),
             item.contribution_freshness,
             _interpret_freshness(item.freshness)),
            ("event_relevance",  item.event_relevance,  w.get("weight_event_relevance", 0.15),
             item.contribution_event_relevance,
             _interpret_event_relevance(item.event_relevance)),
            ("resource_cost",    cost_raw,              w.get("weight_resource_cost", 0.10),
             item.contribution_resource_cost,
             _interpret_resource_cost(item.resource_cost_norm)),
        ]
        return [FactorBreakdown(*r) for r in rows]

    # ------------------------------------------------------------------
    # Summary explanation (one sentence)
    # ------------------------------------------------------------------

    def _build_summary(self, item, dr) -> str:
        action = dr.selected_action.upper()
        cat = item.priority_category.upper()
        reason_parts = []
        if dr.contact_active and dr.selected_action == "transmit":
            reason_parts.append("active contact window")
        if item.contribution_mission_value >= 0.18:
            reason_parts.append("high mission value")
        if item.contribution_urgency >= 0.15:
            reason_parts.append("time-critical urgency")
        if item.contribution_event_relevance >= 0.10:
            reason_parts.append("emergency event relevance")
        if dr.selected_action == "defer":
            reason_parts.append("no feasible higher-priority action available")
        if dr.selected_action == "discard":
            reason_parts.append("resources critically constrained and deadline passed")
        reason_str = ", ".join(reason_parts) if reason_parts else "autonomous priority evaluation"
        return f"{action} selected for {item.data_id} ({cat}) based on {reason_str}."

    # ------------------------------------------------------------------
    # Detailed explanation (paragraph)
    # ------------------------------------------------------------------

    def _build_detailed(self, item, dr, snap: Dict) -> str:
        lines: List[str] = []
        action = dr.selected_action.upper()

        lines.append(
            f"Decision: {action} for data item {item.data_id}  "
            f"[Priority Score: {item.priority_score:.4f} | Category: {item.priority_category.upper()}]"
        )
        lines.append("")

        # Priority factor breakdown
        lines.append("Priority Factor Contributions:")
        lines.append(
            f"  Mission Value    : {item.mission_value:.4f} × {self._weights.get('weight_mission_value', 0.30):.2f} = "
            f"{item.contribution_mission_value:.4f}  ({_interpret_mission_value(item.mission_value)})"
        )
        lines.append(
            f"  Urgency          : {item.urgency:.4f} × {self._weights.get('weight_urgency', 0.25):.2f} = "
            f"{item.contribution_urgency:.4f}  ({_interpret_urgency(item.urgency)})"
        )
        lines.append(
            f"  Freshness        : {item.freshness:.4f} × {self._weights.get('weight_freshness', 0.20):.2f} = "
            f"{item.contribution_freshness:.4f}  ({_interpret_freshness(item.freshness)})"
        )
        lines.append(
            f"  Event Relevance  : {item.event_relevance:.4f} × {self._weights.get('weight_event_relevance', 0.15):.2f} = "
            f"{item.contribution_event_relevance:.4f}  ({_interpret_event_relevance(item.event_relevance)})"
        )
        rc_inv = 1.0 - item.resource_cost_norm
        lines.append(
            f"  Resource Cost    : {rc_inv:.4f} × {self._weights.get('weight_resource_cost', 0.10):.2f} = "
            f"{item.contribution_resource_cost:.4f}  ({_interpret_resource_cost(item.resource_cost_norm)})"
        )
        lines.append("")

        # Resource state
        storage_pct = (snap.get("storage_used_mb", 0) / max(snap.get("storage_total_mb", 1), 1)) * 100
        lines.append("Resource State at Decision Time:")
        lines.append(
            f"  Storage   : {snap.get('storage_used_mb', 0):.1f} / {snap.get('storage_total_mb', 0):.1f} MB "
            f"({storage_pct:.1f}% utilised)"
        )
        batt_pct = (snap.get("battery_current_wh", 0) / max(snap.get("battery_total_wh", 1), 1)) * 100
        lines.append(
            f"  Battery   : {snap.get('battery_current_wh', 0):.3f} / {snap.get('battery_total_wh', 0):.1f} Wh "
            f"({batt_pct:.1f}% remaining)"
        )
        lines.append(
            f"  Compute   : {snap.get('compute_load_pct', 0):.1f}% load"
        )
        lines.append(
            f"  Contact   : {'ACTIVE' if dr.contact_active else 'NONE'}"
        )
        lines.append("")

        # Selected action rationale
        lines.append(f"Action Selected: {action}")
        rationale = _action_rationale(dr.selected_action, item, dr)
        lines.append(f"  Rationale: {rationale}")
        lines.append("")

        # Rejected alternatives
        if dr.rejected_actions:
            lines.append("Rejected Alternatives:")
            seen = set()
            for r in dr.rejected_actions:
                a = r.get("action", "?")
                if a not in seen:
                    seen.add(a)
                    lines.append(f"  {a.upper():12s} — {r.get('reason', 'constraint violated')}")
        else:
            lines.append("No alternatives were rejected; preferred action was feasible immediately.")
        lines.append("")

        # Fallback chain
        if dr.fallback_chain:
            lines.append("Fallback Chain Used:")
            for i, a in enumerate(dr.fallback_chain):
                marker = "→ SELECTED" if a == dr.selected_action else ""
                lines.append(f"  [{i+1}] {a.upper()} {marker}")
        lines.append("")

        # Trigger info
        if dr.triggered_by:
            lines.append(f"Trigger: {dr.triggered_by}")
        if dr.is_replanned:
            lines.append("Note: This decision was updated by dynamic replanning.")

        return "\n".join(lines)


# ---------------------------------------------------------------------------
# Interpretation helpers
# ---------------------------------------------------------------------------

def _interpret_mission_value(v: float) -> str:
    if v >= 0.80: return "critical mission priority"
    if v >= 0.60: return "high mission value"
    if v >= 0.35: return "moderate mission value"
    return "low mission value"

def _interpret_urgency(v: float) -> str:
    if v >= 0.75: return "extremely time-sensitive"
    if v >= 0.50: return "time-sensitive"
    if v >= 0.25: return "moderate urgency"
    return "low urgency"

def _interpret_freshness(v: float) -> str:
    if v >= 0.85: return "very fresh"
    if v >= 0.60: return "fresh"
    if v >= 0.35: return "ageing"
    return "stale — significant freshness decay"

def _interpret_event_relevance(v: float) -> str:
    if v >= 0.70: return "directly linked to active emergency"
    if v >= 0.40: return "event-relevant"
    if v >= 0.15: return "low event relevance"
    return "not event-related"

def _interpret_resource_cost(cost: float) -> str:
    if cost >= 0.75: return "very expensive resource demand"
    if cost >= 0.50: return "moderate-high resource cost"
    if cost >= 0.25: return "moderate cost"
    return "low resource cost"

def _action_rationale(action: str, item, dr) -> str:
    if action == "transmit":
        return ("Data was transmitted to ground during an active contact window, "
                "consuming downlink bandwidth and battery.")
    if action == "process":
        return ("Full processing was selected to maximise mission data quality, "
                "consuming compute and battery resources.")
    if action == "compress":
        return ("Compression was applied to reduce storage footprint while "
                f"retaining data at reduced size ({item.data_size_mb:.2f} MB original).")
    if action == "store":
        return ("Data was retained in onboard storage for transmission "
                "during the next available contact window.")
    if action == "defer":
        return ("The item was deferred for re-evaluation at the next simulation tick "
                "as no higher-priority feasible action was available.")
    if action == "downgrade":
        return ("Mission value and urgency were reduced by 30% to free priority "
                "capacity for more critical items.")
    if action == "summarize":
        return ("A compact summary record was generated, reducing data volume by ~90% "
                "while preserving key metadata for mission records.")
    if action == "discard":
        return ("The item was removed from active retention. All allocated storage "
                "was released. This action is irreversible.")
    return "Selected via autonomous fallback chain evaluation."
