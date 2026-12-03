"""
ISDPA-RO: Intelligent Satellite Data Prioritization and Autonomous Resource Optimization
FastAPI Application Entry Point
"""
import sys
import os
import asyncio
import json
from contextlib import asynccontextmanager
from typing import Set

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

# Add backend directory to path
sys.path.insert(0, os.path.dirname(__file__))

from config import settings
from database.database import init_db

# --- WebSocket Connection Manager ---
class ConnectionManager:
    def __init__(self):
        self.active_connections: Set[WebSocket] = set()

    async def connect(self, websocket: WebSocket):
        await websocket.accept()
        self.active_connections.add(websocket)

    def disconnect(self, websocket: WebSocket):
        self.active_connections.discard(websocket)

    async def broadcast(self, message: dict):
        dead = set()
        for ws in self.active_connections:
            try:
                await ws.send_text(json.dumps(message))
            except Exception:
                dead.add(ws)
        for ws in dead:
            self.active_connections.discard(ws)

    async def send_personal(self, websocket: WebSocket, message: dict):
        try:
            await websocket.send_text(json.dumps(message))
        except Exception:
            self.active_connections.discard(websocket)


manager = ConnectionManager()


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    init_db()
    print(f"✅ ISDPA-RO Backend started — {settings.APP_SHORT_NAME} v{settings.VERSION}")
    yield
    # Shutdown
    print("🛑 ISDPA-RO Backend shutting down")


app = FastAPI(
    title=settings.APP_NAME,
    description="Autonomous Satellite Simulation and Decision Support Platform",
    version=settings.VERSION,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Inject manager into app state for routers to access
app.state.ws_manager = manager

# --- Import and register routers ---
from api.scenarios import router as scenarios_router
from api.simulation import router as simulation_router, set_ws_manager
from api.data_items import router as data_router
from api.decisions import router as decisions_router
from api.resources import router as resources_router
from api.contacts import router as contacts_router
from api.emergencies import router as emergencies_router
from api.replanning import router as replanning_router
from api.replay import router as replay_router
from api.benchmarks import router as benchmarks_router
from api.audit import router as audit_router
from api.reports import router as reports_router

set_ws_manager(manager)

app.include_router(scenarios_router, prefix="/api/scenarios", tags=["Scenarios"])
app.include_router(simulation_router, prefix="/api/simulation", tags=["Simulation"])
app.include_router(data_router, prefix="/api/data", tags=["Data Items"])
app.include_router(decisions_router, prefix="/api/decisions", tags=["Decisions"])
app.include_router(resources_router, prefix="/api/resources", tags=["Resources"])
app.include_router(contacts_router, prefix="/api/contacts", tags=["Contacts"])
app.include_router(emergencies_router, prefix="/api/emergencies", tags=["Emergencies"])
app.include_router(replanning_router, prefix="/api/replanning", tags=["Replanning"])
app.include_router(replay_router, prefix="/api/replay", tags=["Replay"])
app.include_router(benchmarks_router, prefix="/api/benchmarks", tags=["Benchmarks"])
app.include_router(audit_router, prefix="/api/audit", tags=["Audit"])
app.include_router(reports_router, prefix="/api/reports", tags=["Reports"])


@app.get("/", tags=["Root"])
async def root():
    return {
        "app": settings.APP_NAME,
        "short_name": settings.APP_SHORT_NAME,
        "version": settings.VERSION,
        "status": "running",
        "docs": "/docs",
    }


@app.get("/health", tags=["Root"])
async def health():
    return {"status": "healthy", "version": settings.VERSION}


# --- WebSocket endpoint ---
@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    await manager.connect(websocket)
    try:
        await manager.send_personal(websocket, {
            "type": "connected",
            "message": "Connected to ISDPA-RO WebSocket",
        })
        while True:
            try:
                data = await asyncio.wait_for(websocket.receive_text(), timeout=30.0)
                msg = json.loads(data)
                # Handle ping/pong keepalive
                if msg.get("type") == "ping":
                    await manager.send_personal(websocket, {"type": "pong"})
            except asyncio.TimeoutError:
                # Send heartbeat
                await manager.send_personal(websocket, {"type": "heartbeat"})
    except WebSocketDisconnect:
        manager.disconnect(websocket)
    except Exception:
        manager.disconnect(websocket)


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(
        "main:app",
        host="0.0.0.0",
        port=8000,
        reload=True,
        log_level="info",
    )
