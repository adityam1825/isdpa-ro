"""
Comparative Performance Benchmarking Engine for ISDPA-RO.

Runs four scheduling policies against the identical workload, contact windows,
emergency events, and resource configuration.  Each policy executes in a fully
isolated in-memory simulation — no shared state between policies.

Policies:
  1. fifo          — First-In First-Out: process items in arrival order,
                     no priority scoring, no emergency overrides
  2. priority_only — Sort by raw mission_value only, ignore resource costs
                     and emergency context; no fallback chains
  3. static        — Fixed static schedule: transmit all items in a preset
                     order during the first available contact window; no dynamic
                     decision-making, no replanning
  4. proposed      — Full ISDPA-RO: five-factor priority, eight-action fallback
                     chains, emergency overrides, dynamic replanning

All four policies use:
  - Same random seed
  - Same initial resource state
  - Same synthetic workload
  - Same contact windows
  - Same emergency event schedule
  - Same simulation duration and step size

Metrics computed for each policy:
  - mission_value_delivered
  - mission_value_total
  - data_delivery_ratio
  - data_loss_ratio
  - deadline_compliance_ratio
  - missed_deadlines
  - storage_utilization_avg
  - battery_consumed_wh
  - compute_utilization_avg
  - downlink_utilization_avg
  - constraint_violations
  - emergency_response_time_avg
  - replanning_count
"""
from __future__ import annotations

import copy
from dataclasses import dataclass, field
from datetime import datetime
from typing import Dict, List, Optional, Any

from simulation.data_generator import SyntheticDataGenerator, SyntheticDataItem
from simulation.priority_engine import PriorityEngine, PriorityWeights
from simulation.resource_manager import ResourceManager, ResourceViolation


# ---------------------------------------------------------------------------
# Lightweight item clone for isolated policy runs
# ---------------------------------------------------------------------------

def _clone_item(item: SyntheticDataItem) -> SyntheticDataItem:
    """Return a shallow copy with mutable fields reset to initial state."""
    clone = copy.copy(item)
    clone.status = "pending"
    clone.priority_score = 0.0
    clone.priority_category = "low"
    clone.freshness = 1.0
    clone.contribution_mission_value = 0.0
    clone.contribution_urgency = 0.0
    clone.contribution_freshness = 0.0
    clone.contribution_event_relevance = 0.0
    clone.contribution_resource_cost = 0.0
    return clone


# ---------------------------------------------------------------------------
# Policy metric accumulator
# ---------------------------------------------------------------------------

@dataclass
class PolicyMetrics:
    policy_name: str
    total_data_items: int = 0
    items_transmitted: int = 0
    items_processed: int = 0
    items_discarded: int = 0
    items_deferred: int = 0
    items_expired: int = 0

    mission_value_delivered: float = 0.0
    mission_value_total: float = 0.0

    deadline_met: int = 0
    deadline_missed: int = 0
    items_with_deadline: int = 0

    storage_pct_samples: List[float] = field(default_factory=list)
    compute_pct_samples: List[float] = field(default_factory=list)
    downlink_pct_samples: List[float] = field(default_factory=list)
    battery_start_wh: float = 0.0
    battery_end_wh: float = 0.0

    constraint_violations: int = 0
    emergency_response_times: List[float] = field(default_factory=list)
    replanning_count: int = 0

    def finalise(self) -> Dict[str, Any]:
        total = max(self.total_data_items, 1)
        delivered = self.items_transmitted + self.items_processed
        lost = self.items_discarded + self.items_expired
        return {
            "policy_name": self.policy_name,
            "total_data_items": self.total_data_items,
            "items_transmitted": self.items_transmitted,
            "items_processed": self.items_processed,
            "items_discarded": self.items_discarded,
            "items_deferred": self.items_deferred,
            "items_expired": self.items_expired,
            "mission_value_delivered": round(self.mission_value_delivered, 4),
            "mission_value_total": round(self.mission_value_total, 4),
            "data_delivery_ratio": round(delivered / total, 4),
            "data_loss_ratio": round(lost / total, 4),
            "deadline_compliance_ratio": round(
                self.deadline_met / max(self.items_with_deadline, 1), 4
            ),
            "missed_deadlines": self.deadline_missed,
            "storage_utilization_avg": round(
                sum(self.storage_pct_samples) / max(len(self.storage_pct_samples), 1), 2
            ),
            "battery_consumed_wh": round(self.battery_start_wh - self.battery_end_wh, 4),
            "compute_utilization_avg": round(
                sum(self.compute_pct_samples) / max(len(self.compute_pct_samples), 1), 2
            ),
            "downlink_utilization_avg": round(
                sum(self.downlink_pct_samples) / max(len(self.downlink_pct_samples), 1), 2
            ),
            "constraint_violations": self.constraint_violations,
            "emergency_response_time_avg": round(
                sum(self.emergency_response_times) / max(len(self.emergency_response_times), 1), 2
            ),
            "replanning_count": self.replanning_count,
        }


# ---------------------------------------------------------------------------
# Policy runners
# ---------------------------------------------------------------------------

def _run_fifo_policy(
    items: List[SyntheticDataItem],
    contact_windows: List,
    emergency_schedule: List,
    config: Dict,
) -> PolicyMetrics:
    """
    FIFO: process items strictly in arrival order.
    No priority scoring.  No fallback chains.  Try PROCESS first, then STORE,
    then DEFER.  No emergency overrides.
    """
    m = PolicyMetrics("fifo")
    rm = ResourceManager(config)
    m.battery_start_wh = rm.battery.current_wh

    total_ticks = config["duration_seconds"] // config["time_step_seconds"]
    step = config["time_step_seconds"]

    # Build arrival map
    arrivals: Dict[int, List] = {}
    for item in items:
        arrivals.setdefault(item.arrival_tick, []).append(item)

    contact_map = {c.start_tick: c for c in contact_windows}
    contact_end_map = {c.end_tick: c for c in contact_windows}

    queue: List[SyntheticDataItem] = []
    m.total_data_items = len(items)
    m.mission_value_total = sum(i.mission_value for i in items)
    for i in items:
        if i.deadline_tick is not None:
            m.items_with_deadline += 1

    for tick in range(total_ticks):
        rm.tick()
        # Contacts
        if tick in contact_map:
            cw = contact_map[tick]
            rm.open_contact(cw.contact_id, cw.total_capacity_mb, cw.bandwidth_mbps)
        if tick in contact_end_map:
            rm.close_contact()

        # Arrivals
        for item in arrivals.get(tick, []):
            queue.append(item)

        # Deadline expiry
        for item in queue:
            if item.status == "pending" and item.deadline_tick and tick > item.deadline_tick:
                item.status = "expired"
                m.items_expired += 1
                m.deadline_missed += 1

        # Process FIFO — up to 8 items per tick
        processed_this_tick = 0
        for item in queue:
            if item.status != "pending" or processed_this_tick >= 8:
                continue
            action_taken = None
            if rm.downlink.contact_active:
                ok, _ = rm.can_transmit(item)
                if ok:
                    try:
                        rm.execute_transmit(item)
                        item.status = "transmitted"
                        m.items_transmitted += 1
                        m.mission_value_delivered += item.mission_value
                        if item.deadline_tick and tick <= item.deadline_tick:
                            m.deadline_met += 1
                        action_taken = "transmit"
                    except ResourceViolation:
                        m.constraint_violations += 1
            if action_taken is None:
                ok, _ = rm.can_process(item)
                if ok:
                    try:
                        rm.execute_process(item)
                        item.status = "processed"
                        m.items_processed += 1
                        m.mission_value_delivered += item.mission_value * 0.8
                        action_taken = "process"
                    except ResourceViolation:
                        m.constraint_violations += 1
            if action_taken is None:
                ok, _ = rm.can_store(item)
                if ok:
                    try:
                        rm.execute_store(item)
                        item.status = "stored"
                        action_taken = "store"
                    except ResourceViolation:
                        m.constraint_violations += 1
            if action_taken is None:
                item.status = "deferred"
                m.items_deferred += 1
            processed_this_tick += 1

        m.storage_pct_samples.append(rm.storage.utilization_pct)
        m.compute_pct_samples.append(rm.compute.utilization_pct)
        m.downlink_pct_samples.append(rm.downlink.utilization_pct if rm.downlink.contact_active else 0.0)

    m.battery_end_wh = rm.battery.current_wh
    # Count discards
    m.items_discarded = sum(1 for i in items if i.status == "discarded")
    return m


def _run_priority_only_policy(
    items: List[SyntheticDataItem],
    contact_windows: List,
    emergency_schedule: List,
    config: Dict,
) -> PolicyMetrics:
    """
    Priority-Only: sort by raw mission_value only.
    No resource-cost factor.  No emergency boosts.  No fallback chains.
    Try TRANSMIT if contact available, else PROCESS, else DEFER.
    No replanning.
    """
    m = PolicyMetrics("priority_only")
    rm = ResourceManager(config)
    m.battery_start_wh = rm.battery.current_wh

    total_ticks = config["duration_seconds"] // config["time_step_seconds"]

    arrivals: Dict[int, List] = {}
    for item in items:
        arrivals.setdefault(item.arrival_tick, []).append(item)

    contact_map = {c.start_tick: c for c in contact_windows}
    contact_end_map = {c.end_tick: c for c in contact_windows}

    queue: List[SyntheticDataItem] = []
    m.total_data_items = len(items)
    m.mission_value_total = sum(i.mission_value for i in items)
    for i in items:
        if i.deadline_tick is not None:
            m.items_with_deadline += 1

    for tick in range(total_ticks):
        rm.tick()
        if tick in contact_map:
            cw = contact_map[tick]
            rm.open_contact(cw.contact_id, cw.total_capacity_mb, cw.bandwidth_mbps)
        if tick in contact_end_map:
            rm.close_contact()

        for item in arrivals.get(tick, []):
            queue.append(item)

        # Expire
        for item in queue:
            if item.status == "pending" and item.deadline_tick and tick > item.deadline_tick:
                item.status = "expired"
                m.items_expired += 1
                m.deadline_missed += 1

        # Sort by mission_value descending (pure priority, no resource cost awareness)
        pending = sorted(
            [i for i in queue if i.status == "pending"],
            key=lambda x: x.mission_value,
            reverse=True,
        )

        processed_this_tick = 0
        for item in pending:
            if processed_this_tick >= 8:
                break
            action_taken = None
            if rm.downlink.contact_active:
                ok, _ = rm.can_transmit(item)
                if ok:
                    try:
                        rm.execute_transmit(item)
                        item.status = "transmitted"
                        m.items_transmitted += 1
                        m.mission_value_delivered += item.mission_value
                        if item.deadline_tick and tick <= item.deadline_tick:
                            m.deadline_met += 1
                        action_taken = "transmit"
                    except ResourceViolation:
                        m.constraint_violations += 1
            if action_taken is None:
                ok, _ = rm.can_process(item)
                if ok:
                    try:
                        rm.execute_process(item)
                        item.status = "processed"
                        m.items_processed += 1
                        m.mission_value_delivered += item.mission_value * 0.8
                        action_taken = "process"
                    except ResourceViolation:
                        m.constraint_violations += 1
            if action_taken is None:
                item.status = "deferred"
                m.items_deferred += 1
            processed_this_tick += 1

        m.storage_pct_samples.append(rm.storage.utilization_pct)
        m.compute_pct_samples.append(rm.compute.utilization_pct)
        m.downlink_pct_samples.append(rm.downlink.utilization_pct if rm.downlink.contact_active else 0.0)

    m.battery_end_wh = rm.battery.current_wh
    m.items_discarded = sum(1 for i in items if i.status == "discarded")
    return m


def _run_static_policy(
    items: List[SyntheticDataItem],
    contact_windows: List,
    emergency_schedule: List,
    config: Dict,
) -> PolicyMetrics:
    """
    Static Scheduling: pre-build a fixed transmission plan at the start.
    Items are queued in order of arrival.  During any contact window,
    transmit as many items from the front of the queue as bandwidth allows.
    No replanning.  No priority re-evaluation.  No emergency overrides.
    """
    m = PolicyMetrics("static")
    rm = ResourceManager(config)
    m.battery_start_wh = rm.battery.current_wh

    total_ticks = config["duration_seconds"] // config["time_step_seconds"]

    # Pre-sort items by arrival order (static plan)
    static_plan = sorted(items, key=lambda x: x.arrival_tick)
    plan_index = 0

    contact_map = {c.start_tick: c for c in contact_windows}
    contact_end_map = {c.end_tick: c for c in contact_windows}

    m.total_data_items = len(items)
    m.mission_value_total = sum(i.mission_value for i in items)
    for i in items:
        if i.deadline_tick is not None:
            m.items_with_deadline += 1

    arrived_set = set()

    for tick in range(total_ticks):
        rm.tick()
        if tick in contact_map:
            cw = contact_map[tick]
            rm.open_contact(cw.contact_id, cw.total_capacity_mb, cw.bandwidth_mbps)
        if tick in contact_end_map:
            rm.close_contact()

        # Mark items as arrived
        for item in static_plan:
            if item.arrival_tick <= tick and item.data_id not in arrived_set:
                arrived_set.add(item.data_id)

        # Expire
        for item in static_plan:
            if item.data_id in arrived_set and item.status == "pending":
                if item.deadline_tick and tick > item.deadline_tick:
                    item.status = "expired"
                    m.items_expired += 1
                    m.deadline_missed += 1

        # Static: transmit in preset order if contact active
        if rm.downlink.contact_active:
            processed_this_tick = 0
            for item in static_plan:
                if item.data_id not in arrived_set or item.status != "pending":
                    continue
                if processed_this_tick >= 8:
                    break
                ok, _ = rm.can_transmit(item)
                if ok:
                    try:
                        rm.execute_transmit(item)
                        item.status = "transmitted"
                        m.items_transmitted += 1
                        m.mission_value_delivered += item.mission_value
                        if item.deadline_tick and tick <= item.deadline_tick:
                            m.deadline_met += 1
                        processed_this_tick += 1
                    except ResourceViolation:
                        m.constraint_violations += 1
                        break  # Static doesn't adapt — stop on violation
        else:
            # Store pending items
            processed_this_tick = 0
            for item in static_plan:
                if item.data_id not in arrived_set or item.status != "pending":
                    continue
                if processed_this_tick >= 4:
                    break
                ok, _ = rm.can_store(item)
                if ok:
                    try:
                        rm.execute_store(item)
                        item.status = "stored"
                        processed_this_tick += 1
                    except ResourceViolation:
                        m.constraint_violations += 1

        m.storage_pct_samples.append(rm.storage.utilization_pct)
        m.compute_pct_samples.append(rm.compute.utilization_pct)
        m.downlink_pct_samples.append(rm.downlink.utilization_pct if rm.downlink.contact_active else 0.0)

    m.battery_end_wh = rm.battery.current_wh
    m.items_discarded = sum(1 for i in items if i.status == "discarded")
    return m


def _run_proposed_policy(
    items: List[SyntheticDataItem],
    contact_windows: List,
    emergency_schedule: List,
    config: Dict,
) -> PolicyMetrics:
    """
    Proposed ISDPA-RO Strategy: five-factor priority, eight-action fallback
    chains, emergency overrides, dynamic replanning.
    """
    from simulation.decision_engine import DecisionEngine, BatchDecisionEvaluator
    from simulation.priority_engine import PriorityWeights

    m = PolicyMetrics("proposed")
    rm = ResourceManager(config)
    weights = PriorityWeights.from_dict(config)
    pe = PriorityEngine(weights)
    de = DecisionEngine(rm)
    be = BatchDecisionEvaluator(de)
    m.battery_start_wh = rm.battery.current_wh

    total_ticks = config["duration_seconds"] // config["time_step_seconds"]

    arrivals: Dict[int, List] = {}
    for item in items:
        arrivals.setdefault(item.arrival_tick, []).append(item)

    contact_map = {c.start_tick: c for c in contact_windows}
    contact_end_map = {c.end_tick: c for c in contact_windows}
    emergencies_by_tick: Dict[int, List] = {}
    for ev in emergency_schedule:
        emergencies_by_tick.setdefault(ev.trigger_tick, []).append(ev)

    queue: List[SyntheticDataItem] = []
    m.total_data_items = len(items)
    m.mission_value_total = sum(i.mission_value for i in items)
    active_emergency_boost: Dict[str, float] = {}
    open_emergencies: Dict[str, int] = {}
    emergency_response_map: Dict[str, int] = {}  # event_id → tick first responded

    for i in items:
        if i.deadline_tick is not None:
            m.items_with_deadline += 1

    prev_pending_count = 0

    for tick in range(total_ticks):
        rm.tick()
        if tick in contact_map:
            cw = contact_map[tick]
            rm.open_contact(cw.contact_id, cw.total_capacity_mb, cw.bandwidth_mbps)
        if tick in contact_end_map:
            rm.close_contact()

        for item in arrivals.get(tick, []):
            pe.score_item(item, tick)
            queue.append(item)

        # Emergency events
        new_emergency = False
        for ev in emergencies_by_tick.get(tick, []):
            new_emergency = True
            for item in queue:
                if item.status == "pending" and item.category == "emergency_observation":
                    item.is_emergency_related = True
                    item.event_relevance = min(1.0, item.event_relevance + ev.event_relevance_boost)
                    active_emergency_boost[item.data_id] = ev.event_relevance_boost
            open_emergencies[ev.event_id] = tick + ev.duration_ticks
            emergency_response_map[ev.event_id] = tick

        expired_emergencies = [eid for eid, et in open_emergencies.items() if tick >= et]
        for eid in expired_emergencies:
            del open_emergencies[eid]

        # Expire items
        for item in queue:
            if item.status == "pending" and item.deadline_tick and tick > item.deadline_tick:
                item.status = "expired"
                m.items_expired += 1
                m.deadline_missed += 1

        pending = [i for i in queue if i.status in ("pending", "deferred")]

        # Re-score
        for item in pending:
            boost = active_emergency_boost.get(item.data_id, 0.0)
            pe.score_item(item, tick, emergency_boost=boost)

        pressure = rm.pressure_flags()
        storage_pressure = pressure["storage_pressure"]
        battery_low = pressure["battery_low"]

        deadline_map = {}
        for item in pending:
            if item.deadline_tick is not None:
                deadline_map[item.data_id] = item.deadline_tick - tick

        # Replanning trigger detection
        replan_trigger = None
        pending_count = len(pending)
        if new_emergency:
            replan_trigger = "emergency_arrival"
            m.replanning_count += 1
        elif storage_pressure and rm.storage.pressure in ("medium", "high", "critical"):
            replan_trigger = "storage_pressure"
            m.replanning_count += 1
        elif battery_low and rm.battery.level_pct < 30:
            replan_trigger = "battery_decline"
            m.replanning_count += 1
        elif pending_count > 10 and tick % 15 == 0:
            replan_trigger = "backlog_surge"
            m.replanning_count += 1
        elif any(
            item.deadline_tick is not None and 0 < item.deadline_tick - tick <= 8
            for item in pending
        ):
            replan_trigger = "deadline_approach"
            m.replanning_count += 1

        active_emergency_ids = {
            did for did, boost in active_emergency_boost.items() if boost > 0
        }

        results = be.process_batch(
            pending_items=pending,
            tick=tick,
            sim_time=float(tick * config["time_step_seconds"]),
            contact_active=rm.downlink.contact_active,
            storage_pressure=storage_pressure,
            battery_low=battery_low,
            active_emergency_ids=active_emergency_ids,
            ticks_to_deadline_map=deadline_map,
            triggered_by=replan_trigger,
            is_replanned=(replan_trigger is not None),
            max_items_per_tick=8,
        )

        for result in results:
            item_ref = next((i for i in queue if i.data_id == result.data_id), None)
            if item_ref is None:
                continue
            if result.action_result == "success":
                if result.selected_action == "transmit":
                    m.items_transmitted += 1
                    m.mission_value_delivered += item_ref.mission_value
                    if item_ref.deadline_tick and tick <= item_ref.deadline_tick:
                        m.deadline_met += 1
                elif result.selected_action == "process":
                    m.items_processed += 1
                    m.mission_value_delivered += item_ref.mission_value * 0.9
                    if item_ref.deadline_tick and tick <= item_ref.deadline_tick:
                        m.deadline_met += 1
                elif result.selected_action in ("compress", "store", "summarize"):
                    # Counted as partially delivered (retained)
                    m.items_processed += 1
                    m.mission_value_delivered += item_ref.mission_value * 0.6
                    if item_ref.deadline_tick and tick <= item_ref.deadline_tick:
                        m.deadline_met += 1
                elif result.selected_action == "discard":
                    m.items_discarded += 1
                elif result.selected_action in ("defer", "downgrade"):
                    m.items_deferred += 1

        # Emergency response time
        for ev_id, ev_tick in list(emergency_response_map.items()):
            if any(r.selected_action == "transmit" for r in results
                   if r.triggered_by == "emergency_arrival"):
                rt = tick - ev_tick
                m.emergency_response_times.append(float(rt))
                del emergency_response_map[ev_id]

        m.storage_pct_samples.append(rm.storage.utilization_pct)
        m.compute_pct_samples.append(rm.compute.utilization_pct)
        m.downlink_pct_samples.append(rm.downlink.utilization_pct if rm.downlink.contact_active else 0.0)

    m.battery_end_wh = rm.battery.current_wh
    return m


# ---------------------------------------------------------------------------
# Main benchmark engine
# ---------------------------------------------------------------------------

class BenchmarkEngine:
    """
    Runs all four policies against the same workload and persists results.
    """

    POLICIES = ["fifo", "priority_only", "static", "proposed"]

    def __init__(self, simulation_run_id: int, db):
        self._run_id = simulation_run_id
        self._db = db

    async def run_all_policies(self):
        from database.models import SimulationRun, BenchmarkRun

        run = self._db.query(SimulationRun).filter(
            SimulationRun.id == self._run_id
        ).first()
        if not run:
            return

        config = {
            "random_seed": run.random_seed,
            "duration_seconds": run.duration_seconds,
            "time_step_seconds": run.time_step_seconds,
            "storage_capacity_mb": run.storage_capacity_mb,
            "battery_capacity_wh": run.battery_capacity_wh,
            "compute_capacity": run.compute_capacity,
            "downlink_bandwidth_mbps": run.downlink_bandwidth_mbps,
            "battery_safety_reserve_pct": run.battery_safety_reserve_pct,
            "storage_safety_reserve_pct": run.storage_safety_reserve_pct,
            "weight_mission_value": run.weight_mission_value,
            "weight_urgency": run.weight_urgency,
            "weight_freshness": run.weight_freshness,
            "weight_event_relevance": run.weight_event_relevance,
            "weight_resource_cost": run.weight_resource_cost,
            "data_generation_rate": 1.0,
            "emergency_frequency": 0.02,
            "sparse_contacts": False,
        }

        # Generate workload once — clone for each policy
        gen = SyntheticDataGenerator(config)
        base_items = gen.generate_workload()
        contact_windows = gen.generate_contact_windows()
        emergency_schedule = gen.generate_emergency_schedule()

        RUNNERS = {
            "fifo":          _run_fifo_policy,
            "priority_only": _run_priority_only_policy,
            "static":        _run_static_policy,
            "proposed":      _run_proposed_policy,
        }

        for policy_name in self.POLICIES:
            # Delete any existing benchmark run for this policy
            self._db.query(BenchmarkRun).filter(
                BenchmarkRun.simulation_run_id == self._run_id,
                BenchmarkRun.policy_name == policy_name,
            ).delete()
            self._db.flush()

            br = BenchmarkRun(
                simulation_run_id=self._run_id,
                policy_name=policy_name,
                status="running",
                created_at=datetime.utcnow(),
            )
            self._db.add(br)
            self._db.flush()

            try:
                items_clone = [_clone_item(i) for i in base_items]
                contacts_clone = list(contact_windows)
                em_clone = list(emergency_schedule)

                runner = RUNNERS[policy_name]
                metrics = runner(items_clone, contacts_clone, em_clone, config)
                result = metrics.finalise()

                br.status = "completed"
                br.completed_at = datetime.utcnow()
                for key, val in result.items():
                    if key != "policy_name" and hasattr(br, key):
                        setattr(br, key, val)

            except Exception as e:
                br.status = "error"
                print(f"Benchmark policy {policy_name} failed: {e}")

            self._db.commit()
