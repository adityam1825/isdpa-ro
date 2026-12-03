"""Autonomous decisions and explainability API."""
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from typing import Optional
from database.database import get_db
from database.models import DecisionLog, DataItem

router = APIRouter()


@router.get("/{run_id}/logs")
def list_decisions(
    run_id: int,
    action: Optional[str] = Query(None),
    priority_category: Optional[str] = Query(None),
    limit: int = Query(100, le=500),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
):
    q = db.query(DecisionLog).filter(DecisionLog.simulation_run_id == run_id)
    if action:
        q = q.filter(DecisionLog.selected_action == action)
    if priority_category:
        q = q.filter(DecisionLog.priority_category == priority_category)
    total = q.count()
    logs = q.order_by(DecisionLog.tick.desc()).offset(offset).limit(limit).all()
    return {
        "total": total,
        "offset": offset,
        "limit": limit,
        "logs": [d.to_dict() for d in logs],
    }


@router.get("/{run_id}/logs/{log_id}")
def get_decision(run_id: int, log_id: int, db: Session = Depends(get_db)):
    log = db.query(DecisionLog).filter(
        DecisionLog.id == log_id,
        DecisionLog.simulation_run_id == run_id,
    ).first()
    if not log:
        raise HTTPException(status_code=404, detail="Decision log not found")
    item = db.query(DataItem).filter(DataItem.id == log.data_item_id).first()
    return {
        "decision": log.to_dict(),
        "data_item": item.to_dict() if item else None,
    }


@router.get("/{run_id}/action-distribution")
def action_distribution(run_id: int, db: Session = Depends(get_db)):
    logs = db.query(DecisionLog).filter(DecisionLog.simulation_run_id == run_id).all()
    dist = {}
    for log in logs:
        dist[log.selected_action] = dist.get(log.selected_action, 0) + 1
    return {"distribution": dist, "total": len(logs)}


@router.get("/{run_id}/recent")
def recent_decisions(
    run_id: int,
    limit: int = Query(20, le=100),
    db: Session = Depends(get_db),
):
    logs = (db.query(DecisionLog)
            .filter(DecisionLog.simulation_run_id == run_id)
            .order_by(DecisionLog.tick.desc())
            .limit(limit)
            .all())
    result = []
    for log in logs:
        item = db.query(DataItem).filter(DataItem.id == log.data_item_id).first()
        d = log.to_dict()
        d["data_id"] = item.data_id if item else "unknown"
        d["data_category"] = item.category if item else "unknown"
        result.append(d)
    return {"decisions": result}
