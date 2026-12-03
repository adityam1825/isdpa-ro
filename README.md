# Intelligent Satellite Data Prioritization and Autonomous Resource Optimization

**Short Name:** ISDPA-RO  
**Domain:** Space Technology, Autonomous Planning and Resource-Aware Scheduling  
**Application Type:** Web-Based Autonomous Satellite Simulation and Decision Support Platform

---

## Overview

ISDPA-RO simulates a single Earth-observation satellite operating under limited onboard resources. The platform autonomously determines what should happen to each data item based on mission importance, urgency, freshness, event relevance and resource cost.

## Technology Stack

### Backend
- Python 3.11+
- FastAPI
- SQLAlchemy (SQLite)
- Pydantic v2
- WebSockets

### Frontend
- React 18 + TypeScript
- Vite
- Tailwind CSS
- Recharts
- Lucide Icons

## Project Structure

```
ISDPARO/
├── backend/
│   ├── main.py                  # FastAPI application entry point
│   ├── config.py                # Application configuration
│   ├── requirements.txt
│   ├── database/
│   │   ├── models.py            # SQLAlchemy ORM models
│   │   └── database.py          # DB session and engine
│   ├── simulation/
│   │   ├── data_generator.py    # Synthetic workload generator
│   │   ├── priority_engine.py   # Five-factor priority scoring
│   │   ├── resource_manager.py  # Multi-resource safety management
│   │   ├── decision_engine.py   # Eight-action autonomous decisions
│   │   ├── downlink_scheduler.py# Contact-aware downlink scheduling
│   │   ├── emergency_manager.py # Emergency event detection
│   │   ├── replanning_manager.py# Seven-trigger dynamic replanning
│   │   ├── explainability.py    # Decision explainability engine
│   │   ├── replay_engine.py     # Deterministic mission replay
│   │   ├── benchmarking.py      # Comparative policy benchmarking
│   │   └── simulation_runner.py # Main simulation loop
│   ├── api/
│   │   ├── scenarios.py
│   │   ├── simulation.py
│   │   ├── data_items.py
│   │   ├── decisions.py
│   │   ├── resources.py
│   │   ├── contacts.py
│   │   ├── emergencies.py
│   │   ├── replanning.py
│   │   ├── replay.py
│   │   ├── benchmarks.py
│   │   ├── audit.py
│   │   └── reports.py
│   └── tests/
│       └── test_simulation.py
└── frontend/
    ├── package.json
    ├── vite.config.ts
    ├── tailwind.config.js
    └── src/
        ├── App.tsx
        ├── main.tsx
        ├── types/index.ts
        ├── api/client.ts
        ├── hooks/useWebSocket.ts
        ├── store/simulationStore.ts
        ├── components/
        │   ├── Layout.tsx
        │   ├── Sidebar.tsx
        │   ├── Header.tsx
        │   └── ...
        └── pages/
            ├── Dashboard.tsx
            ├── MissionSimulation.tsx
            └── ...
```

## Quick Start

### Backend
```bash
cd backend
pip install -r requirements.txt
python main.py
```

### Frontend
```bash
cd frontend
npm install
npm run dev
```

The API runs on http://localhost:8000  
The frontend runs on http://localhost:5173

## Key Modules

| Module | Description |
|--------|-------------|
| Simulation Configuration | Scenario presets, parameter configuration |
| Synthetic Data Generator | Deterministic workload with fixed seeds |
| Five-Factor Priority Engine | Mission value, urgency, freshness, event relevance, resource cost |
| Resource Manager | Storage, battery, compute, bandwidth constraints |
| Eight-Action Decision Engine | PROCESS, COMPRESS, STORE, TRANSMIT, DEFER, DOWNGRADE, SUMMARIZE, DISCARD |
| Dynamic Replanning | Seven triggers: emergency, storage pressure, battery decline, contact changes, backlog surge, deadline approach, operator request |
| Emergency Manager | Wildfire, weather, flood, subsystem anomaly simulation |
| Downlink Scheduler | Contact-aware transmission with bandwidth budgets |
| Explainability Engine | Human-readable decision explanations |
| Mission Replay | Tick-by-tick deterministic replay |
| Benchmarking | FIFO vs Priority-Only vs Static vs Proposed strategy |

## Academic Context

This platform is designed for IEEE-oriented academic project demonstration, research evaluation and technical presentation of autonomous satellite data management concepts.
