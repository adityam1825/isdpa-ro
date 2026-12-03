"""Resource telemetry and analytics API."""
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from database.database import get_db
from database.models import ResourceSnapshot

router = APIRouter()


@router.get("/{run_id}/snapshots")
def list_snapshots(
    run_id: int,
    limit: int = Query(200, le=1000),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
):
    total = db.query(ResourceSnapshot).filter(ResourceSnapshot.simulation_run_id == run_id).count()
    snaps = (db.query(ResourceSnapshot)
             .filter(ResourceSnapshot.simulation_run_id == run_id)
             .order_by(ResourceSnapshot.tick.asc())
             .offset(offset).limit(limit).all())
    return {"total": total, "snapshots": [s.to_dict() for s in snaps]}


@router.get("/{run_id}/latest")
def latest_snapshot(run_id: int, db: Session = Depends(get_db)):
    snap = (db.query(ResourceSnapshot)
            .filter(ResourceSnapshot.simulation_run_id == run_id)
            .order_by(ResourceSnapshot.tick.desc())
            .first())
    if not snap:
        return {"snapshot": None}
    return {"snapshot": snap.to_dict()}


@router.get("/{run_id}/timeseries")
def timeseries(
    run_id: int,
    metric: str = Query("storage_utilization_pct"),
    db: Session = Depends(get_db),
):
    snaps = (db.query(ResourceSnapshot)
             .filter(ResourceSnapshot.simulation_run_id == run_id)
             .order_by(ResourceSnapshot.tick.asc())
             .all())
    series = []
    for s in snaps:
        value = getattr(s, metric, None)
        if value is not None:
            series.append({"tick": s.tick, "sim_time": s.sim_time, "value": value})
    return {"metric": metric, "series": series}
