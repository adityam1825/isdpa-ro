"""Data item management API."""
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from typing import Optional, List
from database.database import get_db
from database.models import DataItem, DecisionLog

router = APIRouter()


@router.get("/{run_id}/items")
def list_data_items(
    run_id: int,
    status: Optional[str] = Query(None),
    category: Optional[str] = Query(None),
    priority_category: Optional[str] = Query(None),
    limit: int = Query(100, le=500),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
):
    q = db.query(DataItem).filter(DataItem.simulation_run_id == run_id)
    if status:
        q = q.filter(DataItem.status == status)
    if category:
        q = q.filter(DataItem.category == category)
    if priority_category:
        q = q.filter(DataItem.priority_category == priority_category)
    total = q.count()
    items = q.order_by(DataItem.arrival_tick.asc()).offset(offset).limit(limit).all()
    return {
        "total": total,
        "offset": offset,
        "limit": limit,
        "items": [i.to_dict() for i in items],
    }


@router.get("/{run_id}/items/{data_item_id}")
def get_data_item(run_id: int, data_item_id: int, db: Session = Depends(get_db)):
    item = db.query(DataItem).filter(
        DataItem.id == data_item_id,
        DataItem.simulation_run_id == run_id,
    ).first()
    if not item:
        raise HTTPException(status_code=404, detail="Data item not found")
    decisions = db.query(DecisionLog).filter(
        DecisionLog.data_item_id == data_item_id
    ).order_by(DecisionLog.tick.asc()).all()
    return {
        "item": item.to_dict(),
        "decision_history": [d.to_dict() for d in decisions],
    }


@router.get("/{run_id}/stats")
def get_queue_stats(run_id: int, db: Session = Depends(get_db)):
    items = db.query(DataItem).filter(DataItem.simulation_run_id == run_id).all()
    stats = {
        "total": len(items),
        "by_status": {},
        "by_category": {},
        "by_priority": {},
    }
    for item in items:
        stats["by_status"][item.status] = stats["by_status"].get(item.status, 0) + 1
        stats["by_category"][item.category] = stats["by_category"].get(item.category, 0) + 1
        stats["by_priority"][item.priority_category] = stats["by_priority"].get(item.priority_category, 0) + 1
    return stats
