"""Benchmarking API."""
from fastapi import APIRouter, Depends, HTTPException, BackgroundTasks
from sqlalchemy.orm import Session
from pydantic import BaseModel
from database.database import get_db
from database.models import BenchmarkRun, SimulationRun

router = APIRouter()


class BenchmarkRequest(BaseModel):
    simulation_run_id: int


@router.post("/run")
async def run_benchmarks(
    req: BenchmarkRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    run = db.query(SimulationRun).filter(SimulationRun.id == req.simulation_run_id).first()
    if not run:
        raise HTTPException(status_code=404, detail="Simulation not found")
    background_tasks.add_task(_execute_benchmarks, req.simulation_run_id)
    return {"message": "Benchmark execution started", "simulation_run_id": req.simulation_run_id}


async def _execute_benchmarks(run_id: int):
    from simulation.benchmarking import BenchmarkEngine
    from database.database import SessionLocal
    db = SessionLocal()
    try:
        engine = BenchmarkEngine(run_id, db)
        await engine.run_all_policies()
    finally:
        db.close()


@router.get("/{run_id}/results")
def get_benchmark_results(run_id: int, db: Session = Depends(get_db)):
    results = (db.query(BenchmarkRun)
               .filter(BenchmarkRun.simulation_run_id == run_id)
               .all())
    return {"results": [r.to_dict() for r in results]}


@router.get("/{run_id}/comparison")
def get_comparison(run_id: int, db: Session = Depends(get_db)):
    results = (db.query(BenchmarkRun)
               .filter(BenchmarkRun.simulation_run_id == run_id)
               .all())
    if not results:
        return {"comparison": [], "metrics": []}
    metrics = [
        "mission_value_delivered", "data_delivery_ratio", "data_loss_ratio",
        "deadline_compliance_ratio", "storage_utilization_avg", "battery_consumed_wh",
        "compute_utilization_avg", "downlink_utilization_avg",
        "constraint_violations", "emergency_response_time_avg",
    ]
    comparison = []
    for r in results:
        row = {"policy": r.policy_name}
        for m in metrics:
            row[m] = getattr(r, m, 0.0)
        comparison.append(row)
    return {"comparison": comparison, "metrics": metrics}
