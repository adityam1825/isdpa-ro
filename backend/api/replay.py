"""Mission replay API."""
from fastapi import APIRouter, Depends, Query, HTTPException
from sqlalchemy.orm import Session
from database.database import get_db
from database.models import ResourceSnapshot, DecisionLog, MissionEvent, DataItem, SimulationRun

router = APIRouter()


@router.get("/{run_id}/ticks")
def list_ticks(run_id: int, db: Session = Depends(get_db)):
    snaps = (db.query(ResourceSnapshot.tick, ResourceSnapshot.sim_time)
             .filter(ResourceSnapshot.simulation_run_id == run_id)
             .order_by(ResourceSnapshot.tick.asc())
             .all())
    return {"ticks": [{"tick": s.tick, "sim_time": s.sim_time} for s in snaps]}


@router.get("/{run_id}/tick/{tick}")
def get_tick_state(run_id: int, tick: int, db: Session = Depends(get_db)):
    snap = (db.query(ResourceSnapshot)
            .filter(ResourceSnapshot.simulation_run_id == run_id,
                    ResourceSnapshot.tick == tick)
            .first())
    if not snap:
        raise HTTPException(status_code=404, detail=f"No snapshot for tick {tick}")
    decisions = (db.query(DecisionLog)
                 .filter(DecisionLog.simulation_run_id == run_id,
                         DecisionLog.tick == tick)
                 .all())
    events = (db.query(MissionEvent)
              .filter(MissionEvent.simulation_run_id == run_id,
                      MissionEvent.tick == tick)
              .all())
    return {
        "tick": tick,
        "resource_snapshot": snap.to_dict(),
        "decisions": [d.to_dict() for d in decisions],
        "events": [e.to_dict() for e in events],
    }


@router.get("/{run_id}/summary")
def replay_summary(run_id: int, db: Session = Depends(get_db)):
    run = db.query(SimulationRun).filter(SimulationRun.id == run_id).first()
    if not run:
        raise HTTPException(status_code=404, detail="Simulation not found")
    total_ticks = db.query(ResourceSnapshot).filter(ResourceSnapshot.simulation_run_id == run_id).count()
    total_decisions = db.query(DecisionLog).filter(DecisionLog.simulation_run_id == run_id).count()
    total_events = db.query(MissionEvent).filter(MissionEvent.simulation_run_id == run_id).count()
    return {
        "run_id": run_id,
        "total_ticks": total_ticks,
        "total_decisions": total_decisions,
        "total_events": total_events,
        "run": run.to_dict(),
    }
