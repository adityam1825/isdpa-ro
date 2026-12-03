"""Simulation execution and control API."""
import asyncio
from datetime import datetime
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, BackgroundTasks, Request
from sqlalchemy.orm import Session
from pydantic import BaseModel

from database.database import get_db
from database.models import SimulationRun, ResourceSnapshot
from api.scenarios import SimulationConfig, SCENARIO_PRESETS

router = APIRouter()
_ws_manager = None
_running_tasks: dict = {}  # run_id -> asyncio Task


def set_ws_manager(manager):
    global _ws_manager
    _ws_manager = manager


class StartSimulationRequest(BaseModel):
    config: SimulationConfig


@router.post("/start")
async def start_simulation(
    req: StartSimulationRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    config = req.config
    # Validate weights
    weight_sum = (config.weight_mission_value + config.weight_urgency +
                  config.weight_freshness + config.weight_event_relevance +
                  config.weight_resource_cost)
    if abs(weight_sum - 1.0) > 0.01:
        raise HTTPException(status_code=422, detail="Priority weights must sum to 1.0")

    run = SimulationRun(
        name=config.name,
        scenario_name=config.scenario_name,
        random_seed=config.random_seed,
        status="running",
        started_at=datetime.utcnow(),
        duration_seconds=config.duration_seconds,
        time_step_seconds=config.time_step_seconds,
        storage_capacity_mb=config.storage_capacity_mb,
        battery_capacity_wh=config.battery_capacity_wh,
        compute_capacity=config.compute_capacity,
        downlink_bandwidth_mbps=config.downlink_bandwidth_mbps,
        battery_safety_reserve_pct=config.battery_safety_reserve_pct,
        storage_safety_reserve_pct=config.storage_safety_reserve_pct,
        weight_mission_value=config.weight_mission_value,
        weight_urgency=config.weight_urgency,
        weight_freshness=config.weight_freshness,
        weight_event_relevance=config.weight_event_relevance,
        weight_resource_cost=config.weight_resource_cost,
    )
    db.add(run)
    db.commit()
    db.refresh(run)

    run_id = run.id
    # Build config dict for runner
    config_dict = {
        "random_seed": config.random_seed,
        "duration_seconds": config.duration_seconds,
        "time_step_seconds": config.time_step_seconds,
        "storage_capacity_mb": config.storage_capacity_mb,
        "battery_capacity_wh": config.battery_capacity_wh,
        "compute_capacity": config.compute_capacity,
        "downlink_bandwidth_mbps": config.downlink_bandwidth_mbps,
        "battery_safety_reserve_pct": config.battery_safety_reserve_pct,
        "storage_safety_reserve_pct": config.storage_safety_reserve_pct,
        "weight_mission_value": config.weight_mission_value,
        "weight_urgency": config.weight_urgency,
        "weight_freshness": config.weight_freshness,
        "weight_event_relevance": config.weight_event_relevance,
        "weight_resource_cost": config.weight_resource_cost,
        "data_generation_rate": config.data_generation_rate,
        "emergency_frequency": config.emergency_frequency,
        "sparse_contacts": config.sparse_contacts,
    }

    background_tasks.add_task(_run_simulation_task, run_id, config_dict)
    return {"run_id": run_id, "status": "running", "message": "Simulation started"}


async def _run_simulation_task(run_id: int, config_dict: dict):
    from simulation.simulation_runner import SimulationRunner
    from database.database import SessionLocal
    runner = SimulationRunner(run_id, config_dict, _ws_manager)
    _running_tasks[run_id] = asyncio.current_task()
    try:
        await runner.run()
    except asyncio.CancelledError:
        db = SessionLocal()
        try:
            run = db.query(SimulationRun).filter(SimulationRun.id == run_id).first()
            if run:
                run.status = "stopped"
                run.completed_at = datetime.utcnow()
                db.commit()
        finally:
            db.close()
    except Exception as e:
        db = SessionLocal()
        try:
            run = db.query(SimulationRun).filter(SimulationRun.id == run_id).first()
            if run:
                run.status = "error"
                run.completed_at = datetime.utcnow()
                db.commit()
        finally:
            db.close()
        print(f"Simulation {run_id} error: {e}")
    finally:
        _running_tasks.pop(run_id, None)


@router.post("/{run_id}/pause")
async def pause_simulation(run_id: int, db: Session = Depends(get_db)):
    run = db.query(SimulationRun).filter(SimulationRun.id == run_id).first()
    if not run:
        raise HTTPException(status_code=404, detail="Simulation not found")
    if run.status != "running":
        raise HTTPException(status_code=400, detail=f"Cannot pause simulation in status '{run.status}'")
    run.status = "paused"
    db.commit()
    if _ws_manager:
        await _ws_manager.broadcast({"type": "simulation_paused", "run_id": run_id})
    return {"run_id": run_id, "status": "paused"}


@router.post("/{run_id}/resume")
async def resume_simulation(run_id: int, db: Session = Depends(get_db)):
    run = db.query(SimulationRun).filter(SimulationRun.id == run_id).first()
    if not run:
        raise HTTPException(status_code=404, detail="Simulation not found")
    if run.status != "paused":
        raise HTTPException(status_code=400, detail=f"Cannot resume simulation in status '{run.status}'")
    run.status = "running"
    db.commit()
    if _ws_manager:
        await _ws_manager.broadcast({"type": "simulation_resumed", "run_id": run_id})
    return {"run_id": run_id, "status": "running"}


@router.post("/{run_id}/stop")
async def stop_simulation(run_id: int, db: Session = Depends(get_db)):
    run = db.query(SimulationRun).filter(SimulationRun.id == run_id).first()
    if not run:
        raise HTTPException(status_code=404, detail="Simulation not found")
    task = _running_tasks.get(run_id)
    if task:
        task.cancel()
    run.status = "stopped"
    run.completed_at = datetime.utcnow()
    db.commit()
    if _ws_manager:
        await _ws_manager.broadcast({"type": "simulation_stopped", "run_id": run_id})
    return {"run_id": run_id, "status": "stopped"}


@router.post("/{run_id}/replan")
async def operator_replan(run_id: int, db: Session = Depends(get_db)):
    """Trigger operator-requested replanning."""
    run = db.query(SimulationRun).filter(SimulationRun.id == run_id).first()
    if not run:
        raise HTTPException(status_code=404, detail="Simulation not found")
    if _ws_manager:
        await _ws_manager.broadcast({
            "type": "operator_replan_request",
            "run_id": run_id,
        })
    return {"run_id": run_id, "message": "Replanning requested"}


@router.get("/")
def list_simulations(db: Session = Depends(get_db)):
    runs = db.query(SimulationRun).order_by(SimulationRun.created_at.desc()).limit(50).all()
    return {"simulations": [r.to_dict() for r in runs]}


@router.get("/{run_id}")
def get_simulation(run_id: int, db: Session = Depends(get_db)):
    run = db.query(SimulationRun).filter(SimulationRun.id == run_id).first()
    if not run:
        raise HTTPException(status_code=404, detail="Simulation not found")
    return run.to_dict()


@router.get("/{run_id}/status")
def get_status(run_id: int, db: Session = Depends(get_db)):
    run = db.query(SimulationRun).filter(SimulationRun.id == run_id).first()
    if not run:
        raise HTTPException(status_code=404, detail="Simulation not found")
    # Get latest resource snapshot
    snap = (db.query(ResourceSnapshot)
            .filter(ResourceSnapshot.simulation_run_id == run_id)
            .order_by(ResourceSnapshot.tick.desc())
            .first())
    return {
        "run_id": run_id,
        "status": run.status,
        "current_tick": run.current_tick,
        "current_time": run.current_time,
        "total_ticks": run.duration_seconds // run.time_step_seconds,
        "progress_pct": (run.current_tick / max(1, run.duration_seconds // run.time_step_seconds)) * 100,
        "latest_snapshot": snap.to_dict() if snap else None,
    }


@router.delete("/{run_id}")
def delete_simulation(run_id: int, db: Session = Depends(get_db)):
    run = db.query(SimulationRun).filter(SimulationRun.id == run_id).first()
    if not run:
        raise HTTPException(status_code=404, detail="Simulation not found")
    task = _running_tasks.get(run_id)
    if task:
        task.cancel()
    db.delete(run)
    db.commit()
    return {"message": f"Simulation {run_id} deleted"}
