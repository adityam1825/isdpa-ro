"""Emergency events API."""
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from database.database import get_db
from database.models import MissionEvent

router = APIRouter()

EMERGENCY_TYPES = ["wildfire", "severe_weather", "flood", "subsystem_anomaly"]


@router.get("/{run_id}/events")
def list_emergency_events(
    run_id: int,
    event_type: str = Query(None),
    db: Session = Depends(get_db),
):
    q = db.query(MissionEvent).filter(
        MissionEvent.simulation_run_id == run_id,
        MissionEvent.event_type.in_(EMERGENCY_TYPES),
    )
    if event_type:
        q = q.filter(MissionEvent.event_type == event_type)
    events = q.order_by(MissionEvent.tick.asc()).all()
    return {"events": [e.to_dict() for e in events]}


@router.get("/{run_id}/all-events")
def list_all_events(run_id: int, db: Session = Depends(get_db)):
    events = (db.query(MissionEvent)
              .filter(MissionEvent.simulation_run_id == run_id)
              .order_by(MissionEvent.tick.asc())
              .all())
    return {"events": [e.to_dict() for e in events]}


@router.get("/{run_id}/active")
def active_emergencies(run_id: int, db: Session = Depends(get_db)):
    events = (db.query(MissionEvent)
              .filter(MissionEvent.simulation_run_id == run_id,
                      MissionEvent.event_type.in_(EMERGENCY_TYPES),
                      MissionEvent.is_resolved == False)
              .all())
    return {"active_emergencies": [e.to_dict() for e in events]}
