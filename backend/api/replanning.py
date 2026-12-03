"""Dynamic replanning API."""
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from database.database import get_db
from database.models import ReplanningRecord

router = APIRouter()


@router.get("/{run_id}/records")
def list_replanning(
    run_id: int,
    trigger_type: str = Query(None),
    limit: int = Query(50, le=200),
    db: Session = Depends(get_db),
):
    q = db.query(ReplanningRecord).filter(ReplanningRecord.simulation_run_id == run_id)
    if trigger_type:
        q = q.filter(ReplanningRecord.trigger_type == trigger_type)
    records = q.order_by(ReplanningRecord.tick.desc()).limit(limit).all()
    return {"records": [r.to_dict() for r in records]}


@router.get("/{run_id}/stats")
def replanning_stats(run_id: int, db: Session = Depends(get_db)):
    records = db.query(ReplanningRecord).filter(ReplanningRecord.simulation_run_id == run_id).all()
    by_trigger = {}
    total_changes = 0
    for r in records:
        by_trigger[r.trigger_type] = by_trigger.get(r.trigger_type, 0) + 1
        total_changes += r.changes_made
    return {
        "total_replannings": len(records),
        "total_changes": total_changes,
        "by_trigger": by_trigger,
    }
