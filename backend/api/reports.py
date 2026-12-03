"""Reports and exports API."""
import csv
import io
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse, Response
from sqlalchemy.orm import Session
from database.database import get_db
from database.models import SimulationRun, DataItem, DecisionLog, ResourceSnapshot, MissionEvent, BenchmarkRun

router = APIRouter()


@router.get("/{run_id}/summary")
def report_summary(run_id: int, db: Session = Depends(get_db)):
    run = db.query(SimulationRun).filter(SimulationRun.id == run_id).first()
    if not run:
        raise HTTPException(status_code=404, detail="Simulation not found")

    items = db.query(DataItem).filter(DataItem.simulation_run_id == run_id).all()
    decisions = db.query(DecisionLog).filter(DecisionLog.simulation_run_id == run_id).all()
    events = db.query(MissionEvent).filter(MissionEvent.simulation_run_id == run_id).all()
    benchmark_results = db.query(BenchmarkRun).filter(BenchmarkRun.simulation_run_id == run_id).all()

    # Workload summary
    by_category = {}
    by_status = {}
    by_action = {}
    by_priority = {}
    total_mission_value = 0.0
    delivered_mission_value = 0.0

    for item in items:
        by_category[item.category] = by_category.get(item.category, 0) + 1
        by_status[item.status] = by_status.get(item.status, 0) + 1
        by_priority[item.priority_category] = by_priority.get(item.priority_category, 0) + 1
        total_mission_value += item.mission_value
        if item.status in ("transmitted", "processed"):
            delivered_mission_value += item.mission_value

    for d in decisions:
        by_action[d.selected_action] = by_action.get(d.selected_action, 0) + 1

    # Resource utilization
    snaps = db.query(ResourceSnapshot).filter(ResourceSnapshot.simulation_run_id == run_id).all()
    avg_storage = sum(s.storage_utilization_pct for s in snaps) / len(snaps) if snaps else 0
    avg_battery = sum(s.battery_utilization_pct for s in snaps) / len(snaps) if snaps else 0
    avg_compute = sum(s.compute_load_pct for s in snaps) / len(snaps) if snaps else 0

    # Deadline compliance
    items_with_deadline = [i for i in items if i.deadline_tick is not None]
    met_deadlines = [i for i in items_with_deadline
                     if i.action_tick is not None and i.action_tick <= i.deadline_tick]
    deadline_compliance = (len(met_deadlines) / len(items_with_deadline) * 100) if items_with_deadline else 100

    return {
        "run": run.to_dict(),
        "workload": {
            "total_items": len(items),
            "by_category": by_category,
            "by_status": by_status,
            "by_priority": by_priority,
        },
        "actions": {"by_action": by_action},
        "mission_value": {
            "total": round(total_mission_value, 4),
            "delivered": round(delivered_mission_value, 4),
            "ratio": round(delivered_mission_value / max(total_mission_value, 0.001), 4),
        },
        "resources": {
            "avg_storage_pct": round(avg_storage, 2),
            "avg_battery_pct": round(avg_battery, 2),
            "avg_compute_pct": round(avg_compute, 2),
        },
        "deadlines": {
            "total_with_deadline": len(items_with_deadline),
            "met": len(met_deadlines),
            "compliance_pct": round(deadline_compliance, 2),
        },
        "events": {
            "total": len(events),
            "by_type": {e.event_type: 1 for e in events},
        },
        "benchmarks": [b.to_dict() for b in benchmark_results],
    }


@router.get("/{run_id}/export/data-csv")
def export_data_csv(run_id: int, db: Session = Depends(get_db)):
    items = db.query(DataItem).filter(DataItem.simulation_run_id == run_id).all()
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow([
        "data_id", "category", "arrival_tick", "deadline_tick",
        "data_size_mb", "mission_value", "urgency", "freshness",
        "event_relevance", "priority_score", "priority_category",
        "status", "selected_action", "action_tick",
    ])
    for i in items:
        writer.writerow([
            i.data_id, i.category, i.arrival_tick, i.deadline_tick,
            i.data_size_mb, i.mission_value, i.urgency, i.freshness,
            i.event_relevance, i.priority_score, i.priority_category,
            i.status, i.selected_action, i.action_tick,
        ])
    output.seek(0)
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename=data_items_run_{run_id}.csv"},
    )


@router.get("/{run_id}/export/benchmarks-csv")
def export_benchmarks_csv(run_id: int, db: Session = Depends(get_db)):
    results = db.query(BenchmarkRun).filter(BenchmarkRun.simulation_run_id == run_id).all()
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow([
        "policy_name", "total_data_items", "items_transmitted", "items_discarded",
        "mission_value_delivered", "data_delivery_ratio", "deadline_compliance_ratio",
        "storage_utilization_avg", "battery_consumed_wh", "compute_utilization_avg",
        "downlink_utilization_avg", "constraint_violations", "emergency_response_time_avg",
    ])
    for r in results:
        writer.writerow([
            r.policy_name, r.total_data_items, r.items_transmitted, r.items_discarded,
            r.mission_value_delivered, r.data_delivery_ratio, r.deadline_compliance_ratio,
            r.storage_utilization_avg, r.battery_consumed_wh, r.compute_utilization_avg,
            r.downlink_utilization_avg, r.constraint_violations, r.emergency_response_time_avg,
        ])
    output.seek(0)
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename=benchmarks_run_{run_id}.csv"},
    )


@router.get("/{run_id}/export/pdf")
def export_pdf(run_id: int, db: Session = Depends(get_db)):
    """Generate a professional PDF summary report."""
    run = db.query(SimulationRun).filter(SimulationRun.id == run_id).first()
    if not run:
        raise HTTPException(status_code=404, detail="Simulation not found")
    try:
        from reportlab.lib.pagesizes import letter
        from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
        from reportlab.lib.units import inch
        from reportlab.lib import colors
        from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle
        from reportlab.lib.enums import TA_CENTER, TA_LEFT
    except ImportError:
        raise HTTPException(status_code=500, detail="reportlab not installed")

    # Gather data
    items = db.query(DataItem).filter(DataItem.simulation_run_id == run_id).all()
    decisions = db.query(DecisionLog).filter(DecisionLog.simulation_run_id == run_id).all()
    benchmarks = db.query(BenchmarkRun).filter(BenchmarkRun.simulation_run_id == run_id).all()

    buffer = io.BytesIO()
    doc = SimpleDocTemplate(buffer, pagesize=letter, topMargin=0.75*inch, bottomMargin=0.75*inch)
    styles = getSampleStyleSheet()
    story = []

    title_style = ParagraphStyle("title", parent=styles["Title"], fontSize=18, alignment=TA_CENTER, spaceAfter=6)
    subtitle_style = ParagraphStyle("subtitle", parent=styles["Normal"], fontSize=11, alignment=TA_CENTER, textColor=colors.grey, spaceAfter=20)
    h2_style = ParagraphStyle("h2", parent=styles["Heading2"], fontSize=13, spaceAfter=6, spaceBefore=16)
    body_style = styles["Normal"]

    story.append(Paragraph("Intelligent Satellite Data Prioritization", title_style))
    story.append(Paragraph("and Autonomous Resource Optimization", title_style))
    story.append(Paragraph("ISDPA-RO — Mission Simulation Report", subtitle_style))
    story.append(Spacer(1, 0.2*inch))

    # Configuration
    story.append(Paragraph("Simulation Configuration", h2_style))
    cfg_data = [
        ["Parameter", "Value"],
        ["Simulation Name", run.name],
        ["Scenario", run.scenario_name],
        ["Random Seed", str(run.random_seed)],
        ["Duration (s)", str(run.duration_seconds)],
        ["Time Step (s)", str(run.time_step_seconds)],
        ["Storage Capacity", f"{run.storage_capacity_mb:.0f} MB"],
        ["Battery Capacity", f"{run.battery_capacity_wh:.0f} Wh"],
        ["Downlink BW", f"{run.downlink_bandwidth_mbps:.0f} Mbps"],
        ["Status", run.status],
    ]
    cfg_table = Table(cfg_data, colWidths=[3*inch, 3*inch])
    cfg_table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#2563EB")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F3F4F6")]),
        ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#E5E7EB")),
        ("PADDING", (0, 0), (-1, -1), 6),
    ]))
    story.append(cfg_table)

    # Workload summary
    story.append(Paragraph("Generated Workload Summary", h2_style))
    by_cat = {}
    by_status = {}
    for i in items:
        by_cat[i.category] = by_cat.get(i.category, 0) + 1
        by_status[i.status] = by_status.get(i.status, 0) + 1
    story.append(Paragraph(f"Total data items generated: <b>{len(items)}</b>", body_style))
    story.append(Spacer(1, 0.1*inch))
    cat_data = [["Category", "Count"]] + [[k, str(v)] for k, v in by_cat.items()]
    cat_table = Table(cat_data, colWidths=[3*inch, 3*inch])
    cat_table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#059669")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#ECFDF5")]),
        ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#E5E7EB")),
        ("PADDING", (0, 0), (-1, -1), 6),
    ]))
    story.append(cat_table)

    # Action distribution
    story.append(Paragraph("Eight-Action Distribution", h2_style))
    act_dist = {}
    for d in decisions:
        act_dist[d.selected_action] = act_dist.get(d.selected_action, 0) + 1
    if act_dist:
        act_data = [["Action", "Count", "Percentage"]]
        for action, count in sorted(act_dist.items()):
            pct = count / len(decisions) * 100 if decisions else 0
            act_data.append([action.upper(), str(count), f"{pct:.1f}%"])
        act_table = Table(act_data, colWidths=[2*inch, 2*inch, 2*inch])
        act_table.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#EA580C")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#FFF4ED")]),
            ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#E5E7EB")),
            ("PADDING", (0, 0), (-1, -1), 6),
        ]))
        story.append(act_table)

    # Benchmark comparison
    if benchmarks:
        story.append(Paragraph("Benchmark Policy Comparison", h2_style))
        bm_data = [["Policy", "Value Delivered", "Delivery Ratio", "Deadline %", "Violations"]]
        for b in benchmarks:
            bm_data.append([
                b.policy_name.replace("_", " ").title(),
                f"{b.mission_value_delivered:.3f}",
                f"{b.data_delivery_ratio*100:.1f}%",
                f"{b.deadline_compliance_ratio*100:.1f}%",
                str(b.constraint_violations),
            ])
        bm_table = Table(bm_data, colWidths=[1.5*inch, 1.5*inch, 1.5*inch, 1.5*inch, 1*inch])
        bm_table.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#7C3AED")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F5F3FF")]),
            ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#E5E7EB")),
            ("PADDING", (0, 0), (-1, -1), 6),
        ]))
        story.append(bm_table)

    story.append(Spacer(1, 0.3*inch))
    story.append(Paragraph(
        "This report was generated by ISDPA-RO. All results are derived from actual simulation execution. "
        "No results have been fabricated or estimated.",
        ParagraphStyle("footer", parent=styles["Normal"], fontSize=8, textColor=colors.grey, alignment=TA_CENTER)
    ))

    doc.build(story)
    buffer.seek(0)
    return Response(
        content=buffer.read(),
        media_type="application/pdf",
        headers={"Content-Disposition": f"attachment; filename=report_run_{run_id}.pdf"},
    )
