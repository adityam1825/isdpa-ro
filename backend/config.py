"""
Application configuration for ISDPA-RO.
"""
from pydantic_settings import BaseSettings
from typing import Optional


class Settings(BaseSettings):
    APP_NAME: str = "Intelligent Satellite Data Prioritization and Autonomous Resource Optimization"
    APP_SHORT_NAME: str = "ISDPA-RO"
    VERSION: str = "1.0.0"
    DEBUG: bool = True

    DATABASE_URL: str = "sqlite:///./isdparo.db"

    # CORS
    CORS_ORIGINS: list[str] = ["http://localhost:5173", "http://localhost:3000"]

    # WebSocket
    WS_HEARTBEAT_INTERVAL: int = 2  # seconds

    # Simulation defaults
    DEFAULT_SIMULATION_DURATION: int = 3600       # seconds
    DEFAULT_TIME_STEP: int = 10                    # seconds per tick
    DEFAULT_RANDOM_SEED: int = 42
    DEFAULT_STORAGE_CAPACITY: float = 10240.0      # MB
    DEFAULT_BATTERY_CAPACITY: float = 100.0        # Wh
    DEFAULT_COMPUTE_CAPACITY: float = 100.0        # GFLOPS arbitrary units
    DEFAULT_DOWNLINK_BANDWIDTH: float = 150.0      # Mbps
    DEFAULT_BATTERY_SAFETY_RESERVE: float = 10.0   # %
    DEFAULT_STORAGE_SAFETY_RESERVE: float = 5.0    # %

    
class Config:
    env_file = ".env"
    extra = "ignore"

settings = Settings()
