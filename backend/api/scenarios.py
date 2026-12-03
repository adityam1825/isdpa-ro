"""Scenario configuration API."""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from pydantic import BaseModel, field_validator
from typing import Optional, List
from database.database import get_db
from database.models import SimulationRun

router = APIRouter()

SCENARIO_PRESETS = {
    "normal": {
        "name": "Normal Satellite Operations",
        "description": "Standard operations with balanced resource availability.",
        "duration_seconds": 3600,
        "time_step_seconds": 10,
        "random_seed": 42,
        "storage_capacity_mb": 10240.0,
        "battery_capacity_wh": 100.0,
        "compute_capacity": 100.0,
        "downlink_bandwidth_mbps": 150.0,
        "battery_safety_reserve_pct": 10.0,
        "storage_safety_reserve_pct": 5.0,
        "weight_mission_value": 0.30,
        "weight_urgency": 0.25,
        "weight_freshness": 0.20,
        "weight_event_relevance": 0.15,
        "weight_resource_cost": 0.10,
        "data_generation_rate": 1.0,
        "emergency_frequency": 0.02,
    },
    "high_data": {
        "name": "High Data Generation",
        "description": "Elevated data arrival rate stresses storage and processing.",
        "duration_seconds": 3600,
        "time_step_seconds": 10,
        "random_seed": 100,
        "storage_capacity_mb": 10240.0,
        "battery_capacity_wh": 100.0,
        "compute_capacity": 100.0,
        "downlink_bandwidth_mbps": 150.0,
        "battery_safety_reserve_pct": 10.0,
        "storage_safety_reserve_pct": 5.0,
        "weight_mission_value": 0.30,
        "weight_urgency": 0.25,
        "weight_freshness": 0.20,
        "weight_event_relevance": 0.15,
        "weight_resource_cost": 0.10,
        "data_generation_rate": 3.0,
        "emergency_frequency": 0.02,
    },
    "limited_battery": {
        "name": "Limited Battery",
        "description": "Reduced battery capacity forces conservative energy scheduling.",
        "duration_seconds": 3600,
        "time_step_seconds": 10,
        "random_seed": 200,
        "storage_capacity_mb": 10240.0,
        "battery_capacity_wh": 40.0,
        "compute_capacity": 100.0,
        "downlink_bandwidth_mbps": 150.0,
        "battery_safety_reserve_pct": 15.0,
        "storage_safety_reserve_pct": 5.0,
        "weight_mission_value": 0.30,
        "weight_urgency": 0.25,
        "weight_freshness": 0.20,
        "weight_event_relevance": 0.15,
        "weight_resource_cost": 0.10,
        "data_generation_rate": 1.0,
        "emergency_frequency": 0.02,
    },
    "storage_pressure": {
        "name": "Storage Pressure",
        "description": "Limited storage capacity requires aggressive prioritization.",
        "duration_seconds": 3600,
        "time_step_seconds": 10,
        "random_seed": 300,
        "storage_capacity_mb": 2048.0,
        "battery_capacity_wh": 100.0,
        "compute_capacity": 100.0,
        "downlink_bandwidth_mbps": 150.0,
        "battery_safety_reserve_pct": 10.0,
        "storage_safety_reserve_pct": 10.0,
        "weight_mission_value": 0.30,
        "weight_urgency": 0.25,
        "weight_freshness": 0.20,
        "weight_event_relevance": 0.15,
        "weight_resource_cost": 0.10,
        "data_generation_rate": 2.0,
        "emergency_frequency": 0.02,
    },
    "limited_comms": {
        "name": "Limited Communication",
        "description": "Infrequent ground contacts create downlink bottlenecks.",
        "duration_seconds": 3600,
        "time_step_seconds": 10,
        "random_seed": 400,
        "storage_capacity_mb": 10240.0,
        "battery_capacity_wh": 100.0,
        "compute_capacity": 100.0,
        "downlink_bandwidth_mbps": 50.0,
        "battery_safety_reserve_pct": 10.0,
        "storage_safety_reserve_pct": 5.0,
        "weight_mission_value": 0.30,
        "weight_urgency": 0.25,
        "weight_freshness": 0.20,
        "weight_event_relevance": 0.15,
        "weight_resource_cost": 0.10,
        "data_generation_rate": 1.5,
        "emergency_frequency": 0.02,
        "sparse_contacts": True,
    },
    "emergency_response": {
        "name": "Emergency Disaster Response",
        "description": "Frequent emergency events require rapid priority overrides and replanning.",
        "duration_seconds": 3600,
        "time_step_seconds": 10,
        "random_seed": 500,
        "storage_capacity_mb": 10240.0,
        "battery_capacity_wh": 100.0,
        "compute_capacity": 100.0,
        "downlink_bandwidth_mbps": 150.0,
        "battery_safety_reserve_pct": 10.0,
        "storage_safety_reserve_pct": 5.0,
        "weight_mission_value": 0.25,
        "weight_urgency": 0.30,
        "weight_freshness": 0.15,
        "weight_event_relevance": 0.25,
        "weight_resource_cost": 0.05,
        "data_generation_rate": 1.5,
        "emergency_frequency": 0.15,
    },
    "combined_crisis": {
        "name": "Combined Resource Crisis",
        "description": "All resources constrained simultaneously with emergency events.",
        "duration_seconds": 3600,
        "time_step_seconds": 10,
        "random_seed": 999,
        "storage_capacity_mb": 2048.0,
        "battery_capacity_wh": 40.0,
        "compute_capacity": 60.0,
        "downlink_bandwidth_mbps": 50.0,
        "battery_safety_reserve_pct": 15.0,
        "storage_safety_reserve_pct": 10.0,
        "weight_mission_value": 0.30,
        "weight_urgency": 0.25,
        "weight_freshness": 0.20,
        "weight_event_relevance": 0.15,
        "weight_resource_cost": 0.10,
        "data_generation_rate": 2.5,
        "emergency_frequency": 0.10,
        "sparse_contacts": True,
    },
}


class SimulationConfig(BaseModel):
    name: str = "Custom Simulation"
    scenario_name: str = "custom"
    random_seed: int = 42
    duration_seconds: int = 3600
    time_step_seconds: int = 10
    storage_capacity_mb: float = 10240.0
    battery_capacity_wh: float = 100.0
    compute_capacity: float = 100.0
    downlink_bandwidth_mbps: float = 150.0
    battery_safety_reserve_pct: float = 10.0
    storage_safety_reserve_pct: float = 5.0
    weight_mission_value: float = 0.30
    weight_urgency: float = 0.25
    weight_freshness: float = 0.20
    weight_event_relevance: float = 0.15
    weight_resource_cost: float = 0.10
    data_generation_rate: float = 1.0
    emergency_frequency: float = 0.02
    sparse_contacts: bool = False

    @field_validator("weight_mission_value", "weight_urgency", "weight_freshness",
                     "weight_event_relevance", "weight_resource_cost")
    @classmethod
    def weight_range(cls, v):
        if not (0.0 <= v <= 1.0):
            raise ValueError("Weight must be between 0 and 1")
        return v

    @field_validator("duration_seconds")
    @classmethod
    def duration_positive(cls, v):
        if v < 60:
            raise ValueError("Duration must be at least 60 seconds")
        return v

    @field_validator("time_step_seconds")
    @classmethod
    def step_positive(cls, v):
        if v < 1:
            raise ValueError("Time step must be at least 1 second")
        return v


@router.get("/presets")
def list_presets():
    return {"presets": {k: v["name"] for k, v in SCENARIO_PRESETS.items()}}


@router.get("/presets/{preset_id}")
def get_preset(preset_id: str):
    if preset_id not in SCENARIO_PRESETS:
        raise HTTPException(status_code=404, detail=f"Preset '{preset_id}' not found")
    return SCENARIO_PRESETS[preset_id]


@router.get("/presets/{preset_id}/config")
def get_preset_config(preset_id: str):
    if preset_id not in SCENARIO_PRESETS:
        raise HTTPException(status_code=404, detail=f"Preset '{preset_id}' not found")
    p = SCENARIO_PRESETS[preset_id]
    return SimulationConfig(
        name=p["name"],
        scenario_name=preset_id,
        **{k: v for k, v in p.items() if k not in ("name", "description")}
    )


@router.post("/validate")
def validate_config(config: SimulationConfig):
    errors = []
    weight_sum = (config.weight_mission_value + config.weight_urgency +
                  config.weight_freshness + config.weight_event_relevance +
                  config.weight_resource_cost)
    if abs(weight_sum - 1.0) > 0.01:
        errors.append(f"Priority weights must sum to 1.0 (current sum: {weight_sum:.3f})")
    if config.battery_safety_reserve_pct >= 50:
        errors.append("Battery safety reserve should be below 50%")
    if config.storage_safety_reserve_pct >= 30:
        errors.append("Storage safety reserve should be below 30%")
    if errors:
        return {"valid": False, "errors": errors}
    return {"valid": True, "errors": []}
