"""
Main Simulation Runner for ISDPA-RO.

Executes the fixed-time-step simulation loop:
  1. Advance tick.
  2. Apply resource idle costs.
  3. Open / close contact windows.
  4. Inject arriving data items.
  5. Inject scheduled emergency events.
  6. Check replanning triggers.
  7. Re-score pending items.
  8. Run decision engine on highest-priority items.
  9. Persist resource snapshot and decision logs.
  10. Broadcast WebSocket tick update.
  11. Check for deadline expiry.
"""
from __future__ import annotations

import asyncio
import json
from datetime import datetime
from typing import Dict, List, Optional, Any, Set

from database.database import SessionLocal
from database.models import (
    SimulationRun, DataItem, ContactWindow, ResourceSnapshot,
    DecisionLog, MissionEvent, ReplanningRecord,
)
from simulation.data_generator import SyntheticDataGenerator
from simulation.priority_engine import PriorityEngine, PriorityWeights
from simulation.resource_manager import ResourceManager
from simulation.decision_engine import DecisionEngine, BatchDecisionEvaluator
from simulation.explainability import ExplainabilityEngine


class SimulationRunner:
    """
    Orchestrates the complete simulation lifecycle for a single SimulationRun.
    Designed to run as an asyncio background task.
    """

    TICK_SLEEP = 0.05          # seconds between ticks (20× real-time)
    MAX_ITEMS_PER_TICK = 8     # max decisions per tick

    def __init__(self, run_id: int, config: Dict, ws_manager=None):
        self._run_id = run_id
        self._config = config
        self._ws = ws_manager

        # Derived constants
        self._total_ticks = config["duration_seconds"] // config["time_step_seconds"]
        self._step = config["time_step_seconds"]

        # Simulation state (populated during run)
        self._pending_items: List = []           # SyntheticDataItem objects
        self._active_items: List = []            # items in memory (all statuses)
        self._contact_windows: List = []         # SyntheticContactWindow
        self._emergency_schedule: List = []      # ScheduledEmergencyEvent
        self._active_emergency_ids: Set[str] = set()   # data_ids boosted by emergency
        self._active_emergency_data_boost: Dict[str, float] = {}   # data_id → boost
        self._open_emergency_events: Dict[str, int] = {}           # event_id → end_tick
        self._operator_replan_requested: bool = False

        # Engines
        self._resource_manager: Optional[ResourceManager] = None
        self._priority_engine: Optional[PriorityEngine] = None
        self._decision_engine: Optional[DecisionEngine] = None
        self._batch_evaluator: Optional[BatchDecisionEvaluator] = None
        self._explainability: Optional[ExplainabilityEngine] = None

    # ------------------------------------------------------------------
    # Main run loop
    # ------------------------------------------------------------------

    async def run(self):
        """Entry point — runs the full simulation asynchronously."""
        self._setup()
        db = SessionLocal()
        try:
            run = db.query(SimulationRun).filter(SimulationRun.id == self._run_id).first()
            if not run:
                return

            # Phase 1: generate and persist workload
            await self._persist_workload(db)
            await self._persist_contacts(db)

            # Phase 2: tick loop
            current_contact_db_id: Optional[int] = None
            current_contact_remaining_mb: float = 0.0

            for tick in range(self._total_ticks):
                # Check for external pause/stop signals
                db.refresh(run)
                if run.status == "stopped":
                    break
                while run.status == "paused":
                    await asyncio.sleep(0.5)
                    db.refresh(run)
                    if run.status == "stopped":
                        break
                if run.status == "stopped":
                    break

                sim_time = float(tick * self._step)

                # --- Tick resource idle ---
                self._resource_manager.tick()

                # --- Contact window management ---
                contact_active, current_contact_db_id, current_contact_remaining_mb = \
                    self._update_contacts(db, tick, sim_time,
                                          current_contact_db_id, current_contact_remaining_mb)

                # --- Inject arriving data ---
                new_items = self._inject_arrivals(db, tick)

                # --- Emergency events ---
                new_emergencies = self._process_emergencies(db, tick, sim_time)

                # --- Check replanning triggers ---
                replan_trigger = self._check_replan_triggers(
                    tick, sim_time, db,
                    new_emergencies=new_emergencies,
                )

                # --- Re-score all pending items ---
                pending = [i for i in self._active_items if i.status in ("pending", "deferred")]
                for item in pending:
                    boost = self._active_emergency_data_boost.get(item.data_id, 0.0)
                    self._priority_engine.score_item(item, tick, emergency_boost=boost)

                # Sort descending
                pending.sort(key=lambda x: x.priority_score, reverse=True)

                # --- Deadline expiry check ---
                expired_count = 0
                for item in pending:
                    if item.deadline_tick is not None and tick > item.deadline_tick:
                        item.status = "expired"
                        expired_count += 1

                # Re-filter after expiry
                pending = [i for i in pending if i.status in ("pending", "deferred")]

                # --- Pressure flags ---
                pressure = self._resource_manager.pressure_flags()
                storage_pressure = pressure["storage_pressure"]
                battery_low = pressure["battery_low"]

                # Deadline imminence map
                deadline_map = {}
                for item in pending:
                    if item.deadline_tick is not None:
                        deadline_map[item.data_id] = item.deadline_tick - tick

                # --- Run decision engine ---
                results = self._batch_evaluator.process_batch(
                    pending_items=pending,
                    tick=tick,
                    sim_time=sim_time,
                    contact_active=contact_active,
                    storage_pressure=storage_pressure,
                    battery_low=battery_low,
                    active_emergency_ids=self._active_emergency_ids,
                    ticks_to_deadline_map=deadline_map,
                    triggered_by=replan_trigger,
                    is_replanned=(replan_trigger is not None),
                    max_items_per_tick=self.MAX_ITEMS_PER_TICK,
                )

                # --- Persist decisions ---
                snap = self._resource_manager.snapshot()
                self._persist_decisions(db, results, snap, tick, sim_time)

                # --- Persist resource snapshot (every 5 ticks to reduce DB load) ---
                if tick % 5 == 0 or tick == self._total_ticks - 1:
                    self._persist_snapshot(db, tick, sim_time, snap)

                # --- Update run state ---
                run.current_tick = tick
                run.current_time = sim_time
                db.commit()

                # --- Broadcast WebSocket ---
                await self._broadcast_tick(tick, sim_time, snap, results, new_emergencies)

                await asyncio.sleep(self.TICK_SLEEP)

            # Mark complete
            run.status = "completed"
            run.completed_at = datetime.utcnow()
            db.commit()

            # Final snapshot
            snap = self._resource_manager.snapshot()
            self._persist_snapshot(db, self._total_ticks, float(self._total_ticks * self._step), snap)
            db.commit()

            await self._broadcast_complete(snap)

        finally:
            db.close()

    # ------------------------------------------------------------------
    # Setup
    # ------------------------------------------------------------------

    def _setup(self):
        """Initialise all engines from config."""
        weights = PriorityWeights.from_dict(self._config)
        self._resource_manager = ResourceManager(self._config)
        self._priority_engine = PriorityEngine(weights)
        self._decision_engine = DecisionEngine(self._resource_manager)
        self._batch_evaluator = BatchDecisionEvaluator(self._decision_engine)
        self._explainability = ExplainabilityEngine(
            self._run_id,
            {
                "weight_mission_value": self._config.get("weight_mission_value", 0.30),
                "weight_urgency": self._config.get("weight_urgency", 0.25),
                "weight_freshness": self._config.get("weight_freshness", 0.20),
                "weight_event_relevance": self._config.get("weight_event_relevance", 0.15),
                "weight_resource_cost": self._config.get("weight_resource_cost", 0.10),
            },
        )

        # Generate synthetic workload
        gen = SyntheticDataGenerator(self._config)
        self._synthetic_items = gen.generate_workload()          # all items (by arrival tick)
        self._contact_windows_gen = gen.generate_contact_windows()
        self._emergency_schedule = gen.generate_emergency_schedule()

        # Build lookup: tick → list of items
        self._arrivals_by_tick: Dict[int, List] = {}
        for item in self._synthetic_items:
            self._arrivals_by_tick.setdefault(item.arrival_tick, []).append(item)

        # Build lookup: tick → list of emergency events
        self._emergencies_by_tick: Dict[int, List] = {}
        for event in self._emergency_schedule:
            self._emergencies_by_tick.setdefault(event.trigger_tick, []).append(event)

    # ------------------------------------------------------------------
    # Workload persistence
    # ------------------------------------------------------------------

    async def _persist_workload(self, db):
        """Write all synthetic data items to the database (before simulation starts)."""
        batch = []
        for item in self._synthetic_items:
            db_item = DataItem(
                simulation_run_id=self._run_id,
                data_id=item.data_id,
                category=item.category,
                arrival_tick=item.arrival_tick,
                arrival_time=item.arrival_time,
                deadline_tick=item.deadline_tick,
                deadline_time=item.deadline_time,
                data_size_mb=item.data_size_mb,
                processing_cost=item.processing_cost,
                compression_ratio=item.compression_ratio,
                energy_cost_wh=item.energy_cost_wh,
                mission_value=item.mission_value,
                urgency=item.urgency,
                freshness=item.freshness,
                event_relevance=item.event_relevance,
                resource_cost_norm=item.resource_cost_norm,
                is_emergency_related=item.is_emergency_related,
                status="pending",
            )
            batch.append(db_item)
            if len(batch) >= 200:
                db.bulk_save_objects(batch)
                db.flush()
                batch = []
        if batch:
            db.bulk_save_objects(batch)
        db.commit()
        # Reload with IDs
        self._db_items_by_data_id: Dict[str, DataItem] = {}
        all_db = db.query(DataItem).filter(DataItem.simulation_run_id == self._run_id).all()
        for db_item in all_db:
            self._db_items_by_data_id[db_item.data_id] = db_item

    async def _persist_contacts(self, db):
        for cw in self._contact_windows_gen:
            db_cw = ContactWindow(
                simulation_run_id=self._run_id,
                contact_id=cw.contact_id,
                start_tick=cw.start_tick,
                end_tick=cw.end_tick,
                start_time=cw.start_time,
                end_time=cw.end_time,
                bandwidth_mbps=cw.bandwidth_mbps,
                total_capacity_mb=cw.total_capacity_mb,
                ground_station_name=cw.ground_station_name,
                status="scheduled",
            )
            db.add(db_cw)
        db.commit()
        # Build lookup
        self._contact_by_start: Dict[int, ContactWindow] = {}
        self._contact_by_end: Dict[int, ContactWindow] = {}
        db_contacts = db.query(ContactWindow).filter(ContactWindow.simulation_run_id == self._run_id).all()
        for c in db_contacts:
            self._contact_by_start[c.start_tick] = c
            self._contact_by_end[c.end_tick] = c

    # ------------------------------------------------------------------
    # Per-tick helpers
    # ------------------------------------------------------------------

    def _inject_arrivals(self, db, tick: int) -> List:
        """Move items arriving this tick from pre-generated list to active queue."""
        new_items = []
        for synth_item in self._arrivals_by_tick.get(tick, []):
            self._priority_engine.score_item(synth_item, tick)
            # Update DB record with initial priority
            db_item = self._db_items_by_data_id.get(synth_item.data_id)
            if db_item:
                db_item.priority_score = synth_item.priority_score
                db_item.priority_category = synth_item.priority_category
                db_item.freshness = synth_item.freshness
                db_item.contribution_mission_value = synth_item.contribution_mission_value
                db_item.contribution_urgency = synth_item.contribution_urgency
                db_item.contribution_freshness = synth_item.contribution_freshness
                db_item.contribution_event_relevance = synth_item.contribution_event_relevance
                db_item.contribution_resource_cost = synth_item.contribution_resource_cost
            self._active_items.append(synth_item)
            new_items.append(synth_item)
        return new_items

    def _update_contacts(self, db, tick, sim_time, current_contact_db_id, remaining_mb):
        """Open/close contacts, return (contact_active, db_id, remaining_mb)."""
        contact_active = False

        # Open new contact
        if tick in self._contact_by_start:
            cw = self._contact_by_start[tick]
            if cw.status == "scheduled":
                cw.status = "active"
                db.add(cw)
                self._resource_manager.open_contact(cw.contact_id, cw.total_capacity_mb, cw.bandwidth_mbps)
                current_contact_db_id = cw.id
                remaining_mb = cw.total_capacity_mb

        # Close ended contact
        if tick in self._contact_by_end:
            cw = self._contact_by_end[tick]
            if cw.status == "active":
                used = cw.total_capacity_mb - self._resource_manager.downlink.current_contact_remaining_mb
                cw.used_capacity_mb = max(0.0, used)
                cw.status = "completed" if used > 0 else "missed"
                db.add(cw)
                self._resource_manager.close_contact()
                current_contact_db_id = None
                remaining_mb = 0.0

        contact_active = self._resource_manager.downlink.contact_active
        return contact_active, current_contact_db_id, remaining_mb

    def _process_emergencies(self, db, tick: int, sim_time: float) -> List:
        """Trigger emergency events scheduled for this tick."""
        new_events = []
        for event in self._emergencies_by_tick.get(tick, []):
            # Find related data items (emergency_observation category, recently arrived)
            related_ids = []
            for item in self._active_items:
                if item.status == "pending" and item.category == "emergency_observation":
                    related_ids.append(item.data_id)
                    item.is_emergency_related = True
                    item.event_relevance = min(1.0, item.event_relevance + event.event_relevance_boost)
                    self._active_emergency_ids.add(item.data_id)
                    self._active_emergency_data_boost[item.data_id] = event.event_relevance_boost

            # Persist to DB
            db_event = MissionEvent(
                simulation_run_id=self._run_id,
                event_id=event.event_id,
                event_type=event.event_type,
                severity=event.severity,
                tick=tick,
                sim_time=sim_time,
                description=event.description,
                affected_area=event.affected_area,
                event_relevance_boost=event.event_relevance_boost,
                affected_data_ids=related_ids[:20],  # cap list size
            )
            db.add(db_event)
            self._open_emergency_events[event.event_id] = tick + event.duration_ticks
            new_events.append(db_event)

        # Expire finished emergency events
        expired_event_ids = [eid for eid, end_tick in self._open_emergency_events.items() if tick >= end_tick]
        for eid in expired_event_ids:
            del self._open_emergency_events[eid]
            # Mark resolved in DB
            db.query(MissionEvent).filter(
                MissionEvent.simulation_run_id == self._run_id,
                MissionEvent.event_id == eid,
            ).update({"is_resolved": True, "resolved_tick": tick})

        return new_events

    def _check_replan_triggers(self, tick, sim_time, db, new_emergencies=None) -> Optional[str]:
        """Check all seven replanning triggers and persist if fired."""
        from simulation.replanning_manager import ReplanningManager
        pressure = self._resource_manager.pressure_flags()
        battery_pct = self._resource_manager.battery.level_pct
        pending_count = sum(1 for i in self._active_items if i.status in ("pending", "deferred"))

        trigger = None

        if new_emergencies:
            trigger = "emergency_arrival"
        elif pressure["storage_pressure"] and self._resource_manager.storage.pressure in ("medium", "high", "critical"):
            trigger = "storage_pressure"
        elif pressure["battery_low"] and battery_pct < 30:
            trigger = "battery_decline"
        elif pending_count > 10 and tick % 15 == 0:
            # Lower threshold: backlog surge fires more reliably
            trigger = "backlog_surge"
        elif self._operator_replan_requested:
            trigger = "operator_request"
            self._operator_replan_requested = False

        # Deadline approach: any item with deadline in next 8 ticks
        if trigger is None:
            for item in self._active_items:
                if item.status in ("pending", "deferred") and item.deadline_tick is not None:
                    if 0 < item.deadline_tick - tick <= 8:
                        trigger = "deadline_approach"
                        break

        if trigger:
            affected = [i.data_id for i in self._active_items if i.status in ("pending", "deferred")][:20]
            rp = ReplanningRecord(
                simulation_run_id=self._run_id,
                tick=tick,
                sim_time=sim_time,
                trigger_type=trigger,
                trigger_description=_trigger_description(trigger, self._resource_manager),
                affected_items_count=len(affected),
                affected_data_ids=affected,
            )
            db.add(rp)
            # Also persist as a MissionEvent for the event center
            evt = MissionEvent(
                simulation_run_id=self._run_id,
                event_id=f"RP-{tick:05d}",
                event_type=trigger,
                severity="medium",
                tick=tick,
                sim_time=sim_time,
                description=_trigger_description(trigger, self._resource_manager),
            )
            db.add(evt)

        return trigger

    def _persist_decisions(self, db, results, snap, tick, sim_time):
        """Write DecisionLog entries and update DataItem status."""
        for result in results:
            db_item = self._db_items_by_data_id.get(result.data_id)
            if not db_item:
                continue

            # Update DataItem
            db_item.status = next(
                (i.status for i in self._active_items if i.data_id == result.data_id), db_item.status
            )
            db_item.selected_action = result.selected_action
            db_item.action_tick = tick
            db_item.action_time = sim_time
            db_item.priority_score = result.priority_score
            db_item.priority_category = result.priority_category
            db_item.freshness = next(
                (i.freshness for i in self._active_items if i.data_id == result.data_id), db_item.freshness
            )
            db_item.contribution_mission_value = result.contribution_mission_value
            db_item.contribution_urgency = result.contribution_urgency
            db_item.contribution_freshness = result.contribution_freshness
            db_item.contribution_event_relevance = result.contribution_event_relevance
            db_item.contribution_resource_cost = result.contribution_resource_cost

            # DecisionLog
            log = DecisionLog(
                simulation_run_id=self._run_id,
                data_item_id=db_item.id,
                tick=tick,
                sim_time=sim_time,
                priority_score=result.priority_score,
                priority_category=result.priority_category,
                contribution_mission_value=result.contribution_mission_value,
                contribution_urgency=result.contribution_urgency,
                contribution_freshness=result.contribution_freshness,
                contribution_event_relevance=result.contribution_event_relevance,
                contribution_resource_cost=result.contribution_resource_cost,
                selected_action=result.selected_action,
                action_feasible=result.action_feasible,
                action_result=result.action_result,
                storage_used_mb=snap.get("storage_used_mb", 0.0),
                battery_current_wh=snap.get("battery_current_wh", 0.0),
                compute_load_pct=snap.get("compute_load_pct", 0.0),
                contact_active=snap.get("contact_active", False),
                rejected_actions=result.rejected_actions,
                fallback_chain=result.fallback_chain,
                decision_explanation=result.decision_explanation,
                triggered_by=result.triggered_by,
                is_replanned=result.is_replanned,
            )
            db.add(log)
        db.flush()

    def _persist_snapshot(self, db, tick, sim_time, snap):
        pending = sum(1 for i in self._active_items if i.status in ("pending", "deferred"))
        completed = sum(1 for i in self._active_items if i.status in ("processed", "transmitted", "compressed", "summarized"))
        deferred = sum(1 for i in self._active_items if i.status == "deferred")
        discarded = sum(1 for i in self._active_items if i.status == "discarded")
        storage_total = self._resource_manager.storage.total_mb
        storage_used = self._resource_manager.storage.used_mb
        storage_avail = self._resource_manager.storage.available_mb
        storage_pct = self._resource_manager.storage.utilization_pct
        batt_current = self._resource_manager.battery.current_wh
        batt_total = self._resource_manager.battery.total_wh
        batt_pct = self._resource_manager.battery.utilization_pct
        s = ResourceSnapshot(
            simulation_run_id=self._run_id,
            tick=tick,
            sim_time=sim_time,
            storage_used_mb=round(storage_used, 3),
            storage_total_mb=round(storage_total, 3),
            storage_available_mb=round(storage_avail, 3),
            storage_utilization_pct=round(storage_pct, 2),
            battery_current_wh=round(batt_current, 4),
            battery_total_wh=round(batt_total, 4),
            battery_utilization_pct=round(batt_pct, 2),
            compute_load_pct=round(snap.get("compute_load_pct", 0.0), 2),
            compute_available_pct=round(snap.get("compute_available_pct", 100.0), 2),
            downlink_bandwidth_mbps=round(snap.get("downlink_bandwidth_mbps", 0.0), 2),
            downlink_used_mbps=round(snap.get("downlink_used_mbps", 0.0), 2),
            contact_active=snap.get("contact_active", False),
            pending_count=pending,
            completed_count=completed,
            deferred_count=deferred,
            discarded_count=discarded,
        )
        db.add(s)

    # ------------------------------------------------------------------
    # WebSocket broadcasting
    # ------------------------------------------------------------------

    async def _broadcast_tick(self, tick, sim_time, snap, results, new_events):
        if not self._ws:
            return
        try:
            payload = {
                "type": "tick_update",
                "run_id": self._run_id,
                "tick": tick,
                "sim_time": sim_time,
                "resources": snap,
                "decisions": [
                    {
                        "data_id": r.data_id,
                        "action": r.selected_action,
                        "priority": r.priority_score,
                        "category": r.priority_category,
                        "result": r.action_result,
                    }
                    for r in results
                ],
                "new_events": len(new_events),
                "pending_count": sum(1 for i in self._active_items if i.status in ("pending", "deferred")),
            }
            await self._ws.broadcast(payload)
        except Exception:
            pass

    async def _broadcast_complete(self, snap):
        if not self._ws:
            return
        try:
            await self._ws.broadcast({
                "type": "simulation_complete",
                "run_id": self._run_id,
                "final_resources": snap,
            })
        except Exception:
            pass


# ---------------------------------------------------------------------------
# Helper
# ---------------------------------------------------------------------------

def _trigger_description(trigger: str, rm: ResourceManager) -> str:
    if trigger == "emergency_arrival":
        return "Emergency event detected — priority overrides and replanning initiated."
    if trigger == "storage_pressure":
        storage_pct = rm.storage.utilization_pct
        return f"Storage utilization reached {storage_pct:.1f}% — replanning to free capacity."
    if trigger == "battery_decline":
        batt_pct = rm.battery.level_pct
        return f"Battery level dropped to {batt_pct:.1f}% — energy-conservative replanning."
    if trigger == "backlog_surge":
        return "Pending data backlog exceeded threshold — burst replanning initiated."
    if trigger == "deadline_approach":
        return "Data items approaching deadline — priority escalation and replanning."
    if trigger == "operator_request":
        return "Operator-requested replanning initiated."
    if trigger == "contact_change":
        return "Ground-station contact schedule change — downlink replanning."
    return f"Replanning trigger: {trigger}"
