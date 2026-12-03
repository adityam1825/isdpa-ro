"""
SQLAlchemy ORM models for ISDPA-RO.
All entities are associated with a SimulationRun.
"""
from datetime import datetime
from sqlalchemy import (
    Column, Integer, Float, String, Boolean, DateTime,
    ForeignKey, Text, JSON, Index
)
from sqlalchemy.orm import relationship
from database.database import Base


class SimulationRun(Base):
    __tablename__ = "simulation_runs"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(255), nullable=False)
    scenario_name = Column(String(100), nullable=False, default="custom")
    random_seed = Column(Integer, nullable=False, default=42)
    status = Column(String(50), nullable=False, default="pending")
    # pending | running | paused | completed | stopped | error

    # Timing
    created_at = Column(DateTime, default=datetime.utcnow)
    started_at = Column(DateTime, nullable=True)
    completed_at = Column(DateTime, nullable=True)
    duration_seconds = Column(Integer, default=3600)
    time_step_seconds = Column(Integer, default=10)
    current_tick = Column(Integer, default=0)
    current_time = Column(Float, default=0.0)

    # Initial resources
    storage_capacity_mb = Column(Float, default=10240.0)
    battery_capacity_wh = Column(Float, default=100.0)
    compute_capacity = Column(Float, default=100.0)
    downlink_bandwidth_mbps = Column(Float, default=150.0)
    battery_safety_reserve_pct = Column(Float, default=10.0)
    storage_safety_reserve_pct = Column(Float, default=5.0)

    # Priority weights (sum to 1.0)
    weight_mission_value = Column(Float, default=0.30)
    weight_urgency = Column(Float, default=0.25)
    weight_freshness = Column(Float, default=0.20)
    weight_event_relevance = Column(Float, default=0.15)
    weight_resource_cost = Column(Float, default=0.10)

    # Relationships
    data_items = relationship("DataItem", back_populates="simulation_run", cascade="all, delete-orphan")
    contact_windows = relationship("ContactWindow", back_populates="simulation_run", cascade="all, delete-orphan")
    resource_snapshots = relationship("ResourceSnapshot", back_populates="simulation_run", cascade="all, delete-orphan")
    decision_logs = relationship("DecisionLog", back_populates="simulation_run", cascade="all, delete-orphan")
    mission_events = relationship("MissionEvent", back_populates="simulation_run", cascade="all, delete-orphan")
    replanning_records = relationship("ReplanningRecord", back_populates="simulation_run", cascade="all, delete-orphan")
    benchmark_runs = relationship("BenchmarkRun", back_populates="simulation_run", cascade="all, delete-orphan")

    def to_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "scenario_name": self.scenario_name,
            "random_seed": self.random_seed,
            "status": self.status,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "started_at": self.started_at.isoformat() if self.started_at else None,
            "completed_at": self.completed_at.isoformat() if self.completed_at else None,
            "duration_seconds": self.duration_seconds,
            "time_step_seconds": self.time_step_seconds,
            "current_tick": self.current_tick,
            "current_time": self.current_time,
            "storage_capacity_mb": self.storage_capacity_mb,
            "battery_capacity_wh": self.battery_capacity_wh,
            "compute_capacity": self.compute_capacity,
            "downlink_bandwidth_mbps": self.downlink_bandwidth_mbps,
            "battery_safety_reserve_pct": self.battery_safety_reserve_pct,
            "storage_safety_reserve_pct": self.storage_safety_reserve_pct,
            "weight_mission_value": self.weight_mission_value,
            "weight_urgency": self.weight_urgency,
            "weight_freshness": self.weight_freshness,
            "weight_event_relevance": self.weight_event_relevance,
            "weight_resource_cost": self.weight_resource_cost,
        }


class DataItem(Base):
    __tablename__ = "data_items"

    id = Column(Integer, primary_key=True, index=True)
    simulation_run_id = Column(Integer, ForeignKey("simulation_runs.id"), nullable=False, index=True)
    data_id = Column(String(50), nullable=False, index=True)

    # Classification
    category = Column(String(50), nullable=False)
    # housekeeping | routine_science | event_observation | emergency_observation

    # Timing
    arrival_tick = Column(Integer, nullable=False)
    arrival_time = Column(Float, nullable=False)
    deadline_tick = Column(Integer, nullable=True)
    deadline_time = Column(Float, nullable=True)

    # Size and cost
    data_size_mb = Column(Float, nullable=False)
    processing_cost = Column(Float, nullable=False)
    compression_ratio = Column(Float, default=0.6)
    energy_cost_wh = Column(Float, nullable=False)

    # Raw factor values (0-1 normalized)
    mission_value = Column(Float, nullable=False)
    urgency = Column(Float, nullable=False)
    freshness = Column(Float, default=1.0)
    event_relevance = Column(Float, default=0.0)
    resource_cost_norm = Column(Float, nullable=False)

    # Priority score and category
    priority_score = Column(Float, default=0.0)
    priority_category = Column(String(20), default="low")
    # critical | high | medium | low

    # Factor contributions (stored for explainability)
    contribution_mission_value = Column(Float, default=0.0)
    contribution_urgency = Column(Float, default=0.0)
    contribution_freshness = Column(Float, default=0.0)
    contribution_event_relevance = Column(Float, default=0.0)
    contribution_resource_cost = Column(Float, default=0.0)

    # Lifecycle
    status = Column(String(50), default="pending")
    # pending | processing | processed | compressed | stored | transmitting |
    # transmitted | deferred | downgraded | summarized | discarded | expired

    selected_action = Column(String(50), nullable=True)
    action_tick = Column(Integer, nullable=True)
    action_time = Column(Float, nullable=True)

    # Flags
    is_emergency_related = Column(Boolean, default=False)
    emergency_event_id = Column(Integer, ForeignKey("mission_events.id"), nullable=True)
    has_been_replanned = Column(Boolean, default=False)
    is_summary_record = Column(Boolean, default=False)

    # Relationships
    simulation_run = relationship("SimulationRun", back_populates="data_items")
    decision_logs = relationship("DecisionLog", back_populates="data_item", cascade="all, delete-orphan")

    __table_args__ = (
        Index("ix_data_items_run_status", "simulation_run_id", "status"),
        Index("ix_data_items_run_tick", "simulation_run_id", "arrival_tick"),
    )

    def to_dict(self):
        return {
            "id": self.id,
            "simulation_run_id": self.simulation_run_id,
            "data_id": self.data_id,
            "category": self.category,
            "arrival_tick": self.arrival_tick,
            "arrival_time": self.arrival_time,
            "deadline_tick": self.deadline_tick,
            "deadline_time": self.deadline_time,
            "data_size_mb": self.data_size_mb,
            "processing_cost": self.processing_cost,
            "compression_ratio": self.compression_ratio,
            "energy_cost_wh": self.energy_cost_wh,
            "mission_value": self.mission_value,
            "urgency": self.urgency,
            "freshness": self.freshness,
            "event_relevance": self.event_relevance,
            "resource_cost_norm": self.resource_cost_norm,
            "priority_score": self.priority_score,
            "priority_category": self.priority_category,
            "contribution_mission_value": self.contribution_mission_value,
            "contribution_urgency": self.contribution_urgency,
            "contribution_freshness": self.contribution_freshness,
            "contribution_event_relevance": self.contribution_event_relevance,
            "contribution_resource_cost": self.contribution_resource_cost,
            "status": self.status,
            "selected_action": self.selected_action,
            "action_tick": self.action_tick,
            "action_time": self.action_time,
            "is_emergency_related": self.is_emergency_related,
            "has_been_replanned": self.has_been_replanned,
            "is_summary_record": self.is_summary_record,
        }


class ContactWindow(Base):
    __tablename__ = "contact_windows"

    id = Column(Integer, primary_key=True, index=True)
    simulation_run_id = Column(Integer, ForeignKey("simulation_runs.id"), nullable=False, index=True)
    contact_id = Column(String(50), nullable=False)

    start_tick = Column(Integer, nullable=False)
    end_tick = Column(Integer, nullable=False)
    start_time = Column(Float, nullable=False)
    end_time = Column(Float, nullable=False)

    bandwidth_mbps = Column(Float, nullable=False)
    total_capacity_mb = Column(Float, nullable=False)
    used_capacity_mb = Column(Float, default=0.0)

    status = Column(String(30), default="scheduled")
    # scheduled | active | completed | missed | partial

    ground_station_name = Column(String(100), default="GS-Primary")

    simulation_run = relationship("SimulationRun", back_populates="contact_windows")

    def to_dict(self):
        return {
            "id": self.id,
            "simulation_run_id": self.simulation_run_id,
            "contact_id": self.contact_id,
            "start_tick": self.start_tick,
            "end_tick": self.end_tick,
            "start_time": self.start_time,
            "end_time": self.end_time,
            "bandwidth_mbps": self.bandwidth_mbps,
            "total_capacity_mb": self.total_capacity_mb,
            "used_capacity_mb": self.used_capacity_mb,
            "status": self.status,
            "ground_station_name": self.ground_station_name,
        }


class ResourceSnapshot(Base):
    __tablename__ = "resource_snapshots"

    id = Column(Integer, primary_key=True, index=True)
    simulation_run_id = Column(Integer, ForeignKey("simulation_runs.id"), nullable=False, index=True)
    tick = Column(Integer, nullable=False)
    sim_time = Column(Float, nullable=False)

    # Storage (MB)
    storage_used_mb = Column(Float, nullable=False)
    storage_total_mb = Column(Float, nullable=False)
    storage_available_mb = Column(Float, nullable=False)
    storage_utilization_pct = Column(Float, nullable=False)

    # Battery (Wh)
    battery_current_wh = Column(Float, nullable=False)
    battery_total_wh = Column(Float, nullable=False)
    battery_utilization_pct = Column(Float, nullable=False)

    # Compute (0-100)
    compute_load_pct = Column(Float, nullable=False)
    compute_available_pct = Column(Float, nullable=False)

    # Downlink (Mbps)
    downlink_bandwidth_mbps = Column(Float, nullable=False)
    downlink_used_mbps = Column(Float, default=0.0)
    contact_active = Column(Boolean, default=False)

    # Counts
    pending_count = Column(Integer, default=0)
    completed_count = Column(Integer, default=0)
    deferred_count = Column(Integer, default=0)
    discarded_count = Column(Integer, default=0)

    simulation_run = relationship("SimulationRun", back_populates="resource_snapshots")

    __table_args__ = (
        Index("ix_snapshots_run_tick", "simulation_run_id", "tick"),
    )

    def to_dict(self):
        return {
            "id": self.id,
            "simulation_run_id": self.simulation_run_id,
            "tick": self.tick,
            "sim_time": self.sim_time,
            "storage_used_mb": self.storage_used_mb,
            "storage_total_mb": self.storage_total_mb,
            "storage_available_mb": self.storage_available_mb,
            "storage_utilization_pct": self.storage_utilization_pct,
            "battery_current_wh": self.battery_current_wh,
            "battery_total_wh": self.battery_total_wh,
            "battery_utilization_pct": self.battery_utilization_pct,
            "compute_load_pct": self.compute_load_pct,
            "compute_available_pct": self.compute_available_pct,
            "downlink_bandwidth_mbps": self.downlink_bandwidth_mbps,
            "downlink_used_mbps": self.downlink_used_mbps,
            "contact_active": self.contact_active,
            "pending_count": self.pending_count,
            "completed_count": self.completed_count,
            "deferred_count": self.deferred_count,
            "discarded_count": self.discarded_count,
        }


class DecisionLog(Base):
    __tablename__ = "decision_logs"

    id = Column(Integer, primary_key=True, index=True)
    simulation_run_id = Column(Integer, ForeignKey("simulation_runs.id"), nullable=False, index=True)
    data_item_id = Column(Integer, ForeignKey("data_items.id"), nullable=False, index=True)

    tick = Column(Integer, nullable=False)
    sim_time = Column(Float, nullable=False)

    # Priority context
    priority_score = Column(Float, nullable=False)
    priority_category = Column(String(20), nullable=False)
    contribution_mission_value = Column(Float, default=0.0)
    contribution_urgency = Column(Float, default=0.0)
    contribution_freshness = Column(Float, default=0.0)
    contribution_event_relevance = Column(Float, default=0.0)
    contribution_resource_cost = Column(Float, default=0.0)

    # Decision
    selected_action = Column(String(50), nullable=False)
    action_feasible = Column(Boolean, default=True)
    action_result = Column(String(50), default="success")
    # success | rejected | deferred_fallback | error

    # Resource snapshot at decision time
    storage_used_mb = Column(Float, nullable=True)
    battery_current_wh = Column(Float, nullable=True)
    compute_load_pct = Column(Float, nullable=True)
    contact_active = Column(Boolean, default=False)

    # Fallback info
    rejected_actions = Column(JSON, default=list)
    # List of {"action": str, "reason": str}
    fallback_chain = Column(JSON, default=list)
    # List of action strings tried in order

    # Explanation
    decision_explanation = Column(Text, nullable=True)

    # Trigger info
    triggered_by = Column(String(100), nullable=True)
    is_replanned = Column(Boolean, default=False)

    simulation_run = relationship("SimulationRun", back_populates="decision_logs")
    data_item = relationship("DataItem", back_populates="decision_logs")

    __table_args__ = (
        Index("ix_decisions_run_tick", "simulation_run_id", "tick"),
        Index("ix_decisions_run_action", "simulation_run_id", "selected_action"),
    )

    def to_dict(self):
        return {
            "id": self.id,
            "simulation_run_id": self.simulation_run_id,
            "data_item_id": self.data_item_id,
            "tick": self.tick,
            "sim_time": self.sim_time,
            "priority_score": self.priority_score,
            "priority_category": self.priority_category,
            "contribution_mission_value": self.contribution_mission_value,
            "contribution_urgency": self.contribution_urgency,
            "contribution_freshness": self.contribution_freshness,
            "contribution_event_relevance": self.contribution_event_relevance,
            "contribution_resource_cost": self.contribution_resource_cost,
            "selected_action": self.selected_action,
            "action_feasible": self.action_feasible,
            "action_result": self.action_result,
            "storage_used_mb": self.storage_used_mb,
            "battery_current_wh": self.battery_current_wh,
            "compute_load_pct": self.compute_load_pct,
            "contact_active": self.contact_active,
            "rejected_actions": self.rejected_actions,
            "fallback_chain": self.fallback_chain,
            "decision_explanation": self.decision_explanation,
            "triggered_by": self.triggered_by,
            "is_replanned": self.is_replanned,
        }


class MissionEvent(Base):
    __tablename__ = "mission_events"

    id = Column(Integer, primary_key=True, index=True)
    simulation_run_id = Column(Integer, ForeignKey("simulation_runs.id"), nullable=False, index=True)

    event_id = Column(String(50), nullable=False)
    event_type = Column(String(50), nullable=False)
    # emergency_arrival | storage_pressure | battery_decline | contact_change |
    # backlog_surge | deadline_approach | operator_request |
    # wildfire | severe_weather | flood | subsystem_anomaly

    severity = Column(String(20), default="medium")
    # low | medium | high | critical

    tick = Column(Integer, nullable=False)
    sim_time = Column(Float, nullable=False)
    description = Column(Text, nullable=True)

    # For emergency events
    affected_area = Column(String(100), nullable=True)
    event_relevance_boost = Column(Float, default=0.3)
    affected_data_ids = Column(JSON, default=list)

    is_resolved = Column(Boolean, default=False)
    resolved_tick = Column(Integer, nullable=True)

    simulation_run = relationship("SimulationRun", back_populates="mission_events")

    __table_args__ = (
        Index("ix_events_run_tick", "simulation_run_id", "tick"),
        Index("ix_events_run_type", "simulation_run_id", "event_type"),
    )

    def to_dict(self):
        return {
            "id": self.id,
            "simulation_run_id": self.simulation_run_id,
            "event_id": self.event_id,
            "event_type": self.event_type,
            "severity": self.severity,
            "tick": self.tick,
            "sim_time": self.sim_time,
            "description": self.description,
            "affected_area": self.affected_area,
            "event_relevance_boost": self.event_relevance_boost,
            "affected_data_ids": self.affected_data_ids,
            "is_resolved": self.is_resolved,
            "resolved_tick": self.resolved_tick,
        }


class ReplanningRecord(Base):
    __tablename__ = "replanning_records"

    id = Column(Integer, primary_key=True, index=True)
    simulation_run_id = Column(Integer, ForeignKey("simulation_runs.id"), nullable=False, index=True)

    tick = Column(Integer, nullable=False)
    sim_time = Column(Float, nullable=False)

    trigger_type = Column(String(50), nullable=False)
    # emergency_arrival | storage_pressure | battery_decline | contact_change |
    # backlog_surge | deadline_approach | operator_request

    trigger_description = Column(Text, nullable=True)
    affected_items_count = Column(Integer, default=0)
    affected_data_ids = Column(JSON, default=list)

    previous_decisions = Column(JSON, default=dict)
    new_decisions = Column(JSON, default=dict)
    changes_made = Column(Integer, default=0)

    simulation_run = relationship("SimulationRun", back_populates="replanning_records")

    __table_args__ = (
        Index("ix_replanning_run_tick", "simulation_run_id", "tick"),
    )

    def to_dict(self):
        return {
            "id": self.id,
            "simulation_run_id": self.simulation_run_id,
            "tick": self.tick,
            "sim_time": self.sim_time,
            "trigger_type": self.trigger_type,
            "trigger_description": self.trigger_description,
            "affected_items_count": self.affected_items_count,
            "affected_data_ids": self.affected_data_ids,
            "previous_decisions": self.previous_decisions,
            "new_decisions": self.new_decisions,
            "changes_made": self.changes_made,
        }


class BenchmarkRun(Base):
    __tablename__ = "benchmark_runs"

    id = Column(Integer, primary_key=True, index=True)
    simulation_run_id = Column(Integer, ForeignKey("simulation_runs.id"), nullable=False, index=True)

    policy_name = Column(String(50), nullable=False)
    # fifo | priority_only | static | proposed

    status = Column(String(30), default="pending")
    created_at = Column(DateTime, default=datetime.utcnow)
    completed_at = Column(DateTime, nullable=True)

    # Metrics
    total_data_items = Column(Integer, default=0)
    items_transmitted = Column(Integer, default=0)
    items_processed = Column(Integer, default=0)
    items_discarded = Column(Integer, default=0)
    items_deferred = Column(Integer, default=0)
    items_expired = Column(Integer, default=0)

    mission_value_delivered = Column(Float, default=0.0)
    mission_value_total = Column(Float, default=0.0)
    data_delivery_ratio = Column(Float, default=0.0)
    data_loss_ratio = Column(Float, default=0.0)
    deadline_compliance_ratio = Column(Float, default=0.0)
    missed_deadlines = Column(Integer, default=0)

    storage_utilization_avg = Column(Float, default=0.0)
    battery_consumed_wh = Column(Float, default=0.0)
    compute_utilization_avg = Column(Float, default=0.0)
    downlink_utilization_avg = Column(Float, default=0.0)

    constraint_violations = Column(Integer, default=0)
    emergency_response_time_avg = Column(Float, default=0.0)
    replanning_count = Column(Integer, default=0)

    simulation_run = relationship("SimulationRun", back_populates="benchmark_runs")

    def to_dict(self):
        return {
            "id": self.id,
            "simulation_run_id": self.simulation_run_id,
            "policy_name": self.policy_name,
            "status": self.status,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "completed_at": self.completed_at.isoformat() if self.completed_at else None,
            "total_data_items": self.total_data_items,
            "items_transmitted": self.items_transmitted,
            "items_processed": self.items_processed,
            "items_discarded": self.items_discarded,
            "items_deferred": self.items_deferred,
            "items_expired": self.items_expired,
            "mission_value_delivered": self.mission_value_delivered,
            "mission_value_total": self.mission_value_total,
            "data_delivery_ratio": self.data_delivery_ratio,
            "data_loss_ratio": self.data_loss_ratio,
            "deadline_compliance_ratio": self.deadline_compliance_ratio,
            "missed_deadlines": self.missed_deadlines,
            "storage_utilization_avg": self.storage_utilization_avg,
            "battery_consumed_wh": self.battery_consumed_wh,
            "compute_utilization_avg": self.compute_utilization_avg,
            "downlink_utilization_avg": self.downlink_utilization_avg,
            "constraint_violations": self.constraint_violations,
            "emergency_response_time_avg": self.emergency_response_time_avg,
            "replanning_count": self.replanning_count,
        }
