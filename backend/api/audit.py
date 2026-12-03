"""Audit log API."""
import csv
import io
from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
from database.database import get_db
from database.models import DecisionLog, DataItem

router = APIRouter()


@router.get("/{run_id}/logs")
def audit_logs(
    run_id: int,
    action: str = Query(None),
    priority_category: str = Query(None),
    search: str = Query(None),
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
    result = []
    for log in logs:
        item = db.query(DataItem).filter(DataItem.id == log.data_item_id).first()
        d = log.to_dict()
        d["data_id"] = item.data_id if item else "unknown"
        d["data_category"] = item.category if item else "unknown"
        result.append(d)
    return {"total": total, "logs": result}


@router.get("/{run_id}/export/csv")
def export_csv(run_id: int, db: Session = Depends(get_db)):
    logs = (db.query(DecisionLog)
            .filter(DecisionLog.simulation_run_id == run_id)
            .order_by(DecisionLog.tick.asc())
            .all())
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow([
        "id", "tick", "sim_time", "data_item_id", "priority_score",
        "priority_category", "selected_action", "action_result",
        "storage_used_mb", "battery_current_wh", "contact_active",
        "triggered_by", "is_replanned", "decision_explanation",
    ])
    for log in logs:
        writer.writerow([
            log.id, log.tick, log.sim_time, log.data_item_id,
            log.priority_score, log.priority_category, log.selected_action,
            log.action_result, log.storage_used_mb, log.battery_current_wh,
            log.contact_active, log.triggered_by, log.is_replanned,
            log.decision_explanation,
        ])
    output.seek(0)
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename=audit_run_{run_id}.csv"},
    )
