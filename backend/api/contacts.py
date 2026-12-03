"""Ground-station contact window API."""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from database.database import get_db
from database.models import ContactWindow

router = APIRouter()


@router.get("/{run_id}/windows")
def list_contacts(run_id: int, db: Session = Depends(get_db)):
    windows = (db.query(ContactWindow)
               .filter(ContactWindow.simulation_run_id == run_id)
               .order_by(ContactWindow.start_tick.asc())
               .all())
    return {"windows": [w.to_dict() for w in windows]}


@router.get("/{run_id}/active")
def active_contact(run_id: int, db: Session = Depends(get_db)):
    window = (db.query(ContactWindow)
              .filter(ContactWindow.simulation_run_id == run_id,
                      ContactWindow.status == "active")
              .first())
    return {"active": window.to_dict() if window else None}


@router.get("/{run_id}/stats")
def contact_stats(run_id: int, db: Session = Depends(get_db)):
    windows = db.query(ContactWindow).filter(ContactWindow.simulation_run_id == run_id).all()
    stats = {"total": len(windows), "by_status": {}}
    total_capacity = 0.0
    total_used = 0.0
    for w in windows:
        stats["by_status"][w.status] = stats["by_status"].get(w.status, 0) + 1
        total_capacity += w.total_capacity_mb
        total_used += w.used_capacity_mb
    stats["total_capacity_mb"] = total_capacity
    stats["total_used_mb"] = total_used
    stats["utilization_pct"] = (total_used / total_capacity * 100) if total_capacity > 0 else 0
    return stats
