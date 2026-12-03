"""
Multi-Resource Safety Manager for ISDPA-RO.

Tracks four independent resource pools:
  1. Storage      (MB)
  2. Battery      (Wh)
  3. Processing   (compute units, 0-100 %)
  4. Communication (Mbps bandwidth, only during contacts)

Hard resource checks are enforced independently.  Every proposed action
is validated before execution.  Rejections are recorded with the exact
constraint that caused the rejection.

No priority score and no emergency status can override a hard resource limit.
"""
from dataclasses import dataclass, field
from typing import List, Dict, Optional, Tuple


# ---------------------------------------------------------------------------
# Resource state
# ---------------------------------------------------------------------------

@dataclass
class StorageState:
    total_mb: float
    used_mb: float = 0.0
    safety_reserve_pct: float = 5.0

    @property
    def available_mb(self) -> float:
        return max(0.0, self.total_mb - self.used_mb)

    @property
    def utilization_pct(self) -> float:
        return (self.used_mb / self.total_mb * 100.0) if self.total_mb > 0 else 0.0

    @property
    def reserve_mb(self) -> float:
        return self.total_mb * self.safety_reserve_pct / 100.0

    @property
    def usable_mb(self) -> float:
        """Storage available minus safety reserve."""
        return max(0.0, self.total_mb - self.used_mb - self.reserve_mb)

    @property
    def pressure(self) -> str:
        """none | low | medium | high | critical"""
        pct = self.utilization_pct
        if pct < 50:  return "none"
        if pct < 70:  return "low"
        if pct < 85:  return "medium"
        if pct < 95:  return "high"
        return "critical"

    def can_store(self, size_mb: float) -> Tuple[bool, str]:
        if size_mb <= self.usable_mb:
            return True, ""
        return False, (
            f"Insufficient storage: need {size_mb:.2f} MB, "
            f"usable {self.usable_mb:.2f} MB "
            f"(used {self.used_mb:.2f}/{self.total_mb:.2f} MB, "
            f"reserve {self.reserve_mb:.2f} MB)"
        )

    def allocate(self, size_mb: float):
        ok, reason = self.can_store(size_mb)
        if not ok:
            raise ResourceViolation("storage", reason)
        self.used_mb = min(self.total_mb, self.used_mb + size_mb)

    def release(self, size_mb: float):
        self.used_mb = max(0.0, self.used_mb - size_mb)

    def snapshot(self) -> Dict:
        return {
            "storage_used_mb": round(self.used_mb, 3),
            "storage_total_mb": round(self.total_mb, 3),
            "storage_available_mb": round(self.available_mb, 3),
            "storage_utilization_pct": round(self.utilization_pct, 2),
        }


@dataclass
class BatteryState:
    total_wh: float
    current_wh: float = None          # type: ignore
    safety_reserve_pct: float = 10.0
    base_drain_per_tick_wh: float = 0.005  # idle power drain per tick

    def __post_init__(self):
        if self.current_wh is None:
            self.current_wh = self.total_wh

    @property
    def utilization_pct(self) -> float:
        return ((self.total_wh - self.current_wh) / self.total_wh * 100.0) if self.total_wh > 0 else 0.0

    @property
    def reserve_wh(self) -> float:
        return self.total_wh * self.safety_reserve_pct / 100.0

    @property
    def usable_wh(self) -> float:
        return max(0.0, self.current_wh - self.reserve_wh)

    @property
    def level_pct(self) -> float:
        return (self.current_wh / self.total_wh * 100.0) if self.total_wh > 0 else 0.0

    def can_consume(self, energy_wh: float) -> Tuple[bool, str]:
        if energy_wh <= self.usable_wh:
            return True, ""
        return False, (
            f"Insufficient battery: need {energy_wh:.4f} Wh, "
            f"usable {self.usable_wh:.4f} Wh "
            f"(current {self.current_wh:.4f}/{self.total_wh:.4f} Wh, "
            f"reserve {self.reserve_wh:.4f} Wh)"
        )

    def consume(self, energy_wh: float):
        ok, reason = self.can_consume(energy_wh)
        if not ok:
            raise ResourceViolation("battery", reason)
        self.current_wh = max(0.0, self.current_wh - energy_wh)

    def recharge(self, energy_wh: float):
        self.current_wh = min(self.total_wh, self.current_wh + energy_wh)

    def tick_drain(self):
        """Apply idle power drain each tick."""
        self.current_wh = max(0.0, self.current_wh - self.base_drain_per_tick_wh)

    def snapshot(self) -> Dict:
        return {
            "battery_current_wh": round(self.current_wh, 4),
            "battery_total_wh": round(self.total_wh, 4),
            "battery_utilization_pct": round(self.utilization_pct, 2),
            "battery_level_pct": round(self.level_pct, 2),
        }


@dataclass
class ComputeState:
    capacity: float = 100.0           # arbitrary 0-100 units
    current_load: float = 0.0
    decay_per_tick: float = 15.0      # processing jobs complete per tick

    @property
    def available(self) -> float:
        return max(0.0, self.capacity - self.current_load)

    @property
    def utilization_pct(self) -> float:
        return (self.current_load / self.capacity * 100.0) if self.capacity > 0 else 0.0

    def can_process(self, cost: float) -> Tuple[bool, str]:
        if cost <= self.available:
            return True, ""
        return False, (
            f"Insufficient compute: need {cost:.2f} units, "
            f"available {self.available:.2f}/{self.capacity:.2f}"
        )

    def add_load(self, cost: float):
        ok, reason = self.can_process(cost)
        if not ok:
            raise ResourceViolation("compute", reason)
        self.current_load = min(self.capacity, self.current_load + cost)

    def tick_decay(self):
        """Processing jobs naturally complete each tick."""
        self.current_load = max(0.0, self.current_load - self.decay_per_tick)

    def snapshot(self) -> Dict:
        return {
            "compute_load_pct": round(self.utilization_pct, 2),
            "compute_available_pct": round((self.available / self.capacity * 100.0) if self.capacity > 0 else 0.0, 2),
        }


@dataclass
class DownlinkState:
    bandwidth_mbps: float = 150.0
    used_mbps: float = 0.0
    contact_active: bool = False
    current_contact_id: Optional[str] = None
    current_contact_remaining_mb: float = 0.0

    @property
    def available_mbps(self) -> float:
        return max(0.0, self.bandwidth_mbps - self.used_mbps)

    @property
    def utilization_pct(self) -> float:
        return (self.used_mbps / self.bandwidth_mbps * 100.0) if self.bandwidth_mbps > 0 else 0.0

    def can_transmit(self, size_mb: float, step_seconds: int = 10) -> Tuple[bool, str]:
        if not self.contact_active:
            return False, "No active ground-station contact window"
        # Check capacity remaining in this contact
        if size_mb > self.current_contact_remaining_mb:
            return False, (
                f"Contact capacity exhausted: need {size_mb:.2f} MB, "
                f"remaining {self.current_contact_remaining_mb:.2f} MB"
            )
        return True, ""

    def transmit(self, size_mb: float, step_seconds: int = 10):
        ok, reason = self.can_transmit(size_mb, step_seconds)
        if not ok:
            raise ResourceViolation("downlink", reason)
        self.current_contact_remaining_mb -= size_mb
        self.used_mbps = min(self.bandwidth_mbps, size_mb * 8 / step_seconds)

    def open_contact(self, contact_id: str, remaining_mb: float, bw: float):
        self.contact_active = True
        self.current_contact_id = contact_id
        self.current_contact_remaining_mb = remaining_mb
        self.bandwidth_mbps = bw

    def close_contact(self):
        self.contact_active = False
        self.current_contact_id = None
        self.current_contact_remaining_mb = 0.0
        self.used_mbps = 0.0

    def snapshot(self) -> Dict:
        return {
            "downlink_bandwidth_mbps": round(self.bandwidth_mbps, 2),
            "downlink_used_mbps": round(self.used_mbps, 2),
            "contact_active": self.contact_active,
        }


# ---------------------------------------------------------------------------
# Combined resource manager
# ---------------------------------------------------------------------------

@dataclass
class RejectedAction:
    action: str
    constraint: str    # storage | battery | compute | downlink | policy
    reason: str


class ResourceViolation(Exception):
    def __init__(self, constraint: str, reason: str):
        super().__init__(reason)
        self.constraint = constraint
        self.reason = reason


class ResourceManager:
    """
    Central resource manager.  Tracks all four resources and validates
    every proposed action before execution.
    """

    def __init__(self, config: Dict):
        self.storage = StorageState(
            total_mb=config.get("storage_capacity_mb", 10240.0),
            safety_reserve_pct=config.get("storage_safety_reserve_pct", 5.0),
        )
        self.battery = BatteryState(
            total_wh=config.get("battery_capacity_wh", 100.0),
            safety_reserve_pct=config.get("battery_safety_reserve_pct", 10.0),
        )
        self.compute = ComputeState(
            capacity=config.get("compute_capacity", 100.0),
        )
        self.downlink = DownlinkState(
            bandwidth_mbps=config.get("downlink_bandwidth_mbps", 150.0),
        )
        self._step_seconds = config.get("time_step_seconds", 10)
        self._rejected_log: List[RejectedAction] = []

    # ------------------------------------------------------------------
    # Tick maintenance
    # ------------------------------------------------------------------

    def tick(self):
        """Call once per simulation tick to apply idle costs and decay."""
        self.battery.tick_drain()
        self.compute.tick_decay()
        self.downlink.used_mbps = 0.0   # reset per-tick usage

    # ------------------------------------------------------------------
    # Contact window management
    # ------------------------------------------------------------------

    def open_contact(self, contact_id: str, remaining_mb: float, bw: float):
        self.downlink.open_contact(contact_id, remaining_mb, bw)

    def close_contact(self):
        self.downlink.close_contact()

    # ------------------------------------------------------------------
    # Action feasibility checks (non-mutating)
    # ------------------------------------------------------------------

    def can_process(self, item) -> Tuple[bool, List[RejectedAction]]:
        rejected = []
        ok_bat, r_bat = self.battery.can_consume(item.energy_cost_wh)
        ok_cmp, r_cmp = self.compute.can_process(item.processing_cost)
        if not ok_bat:
            rejected.append(RejectedAction("process", "battery", r_bat))
        if not ok_cmp:
            rejected.append(RejectedAction("process", "compute", r_cmp))
        return len(rejected) == 0, rejected

    def can_compress(self, item) -> Tuple[bool, List[RejectedAction]]:
        rejected = []
        compress_energy = item.energy_cost_wh * 0.4
        compress_compute = item.processing_cost * 0.6
        ok_bat, r_bat = self.battery.can_consume(compress_energy)
        ok_cmp, r_cmp = self.compute.can_process(compress_compute)
        if not ok_bat:
            rejected.append(RejectedAction("compress", "battery", r_bat))
        if not ok_cmp:
            rejected.append(RejectedAction("compress", "compute", r_cmp))
        return len(rejected) == 0, rejected

    def can_store(self, item) -> Tuple[bool, List[RejectedAction]]:
        rejected = []
        ok_sto, r_sto = self.storage.can_store(item.data_size_mb)
        if not ok_sto:
            rejected.append(RejectedAction("store", "storage", r_sto))
        return len(rejected) == 0, rejected

    def can_transmit(self, item) -> Tuple[bool, List[RejectedAction]]:
        rejected = []
        ok_dl, r_dl = self.downlink.can_transmit(item.data_size_mb, self._step_seconds)
        ok_bat, r_bat = self.battery.can_consume(item.energy_cost_wh * 0.5)
        if not ok_dl:
            rejected.append(RejectedAction("transmit", "downlink", r_dl))
        if not ok_bat:
            rejected.append(RejectedAction("transmit", "battery", r_bat))
        return len(rejected) == 0, rejected

    def can_summarize(self, item) -> Tuple[bool, List[RejectedAction]]:
        rejected = []
        summary_energy = item.energy_cost_wh * 0.2
        summary_compute = item.processing_cost * 0.3
        summary_size = item.data_size_mb * 0.1
        ok_bat, r_bat = self.battery.can_consume(summary_energy)
        ok_cmp, r_cmp = self.compute.can_process(summary_compute)
        ok_sto, r_sto = self.storage.can_store(summary_size)
        if not ok_bat:
            rejected.append(RejectedAction("summarize", "battery", r_bat))
        if not ok_cmp:
            rejected.append(RejectedAction("summarize", "compute", r_cmp))
        if not ok_sto:
            rejected.append(RejectedAction("summarize", "storage", r_sto))
        return len(rejected) == 0, rejected

    # ------------------------------------------------------------------
    # Action execution (mutating)
    # ------------------------------------------------------------------

    def execute_process(self, item) -> Dict:
        self.battery.consume(item.energy_cost_wh)
        self.compute.add_load(item.processing_cost)
        return {"action": "process", "energy_used": item.energy_cost_wh,
                "compute_used": item.processing_cost}

    def execute_compress(self, item) -> Dict:
        compress_energy = item.energy_cost_wh * 0.4
        compress_compute = item.processing_cost * 0.6
        self.battery.consume(compress_energy)
        self.compute.add_load(compress_compute)
        compressed_size = item.data_size_mb * item.compression_ratio
        return {"action": "compress", "energy_used": compress_energy,
                "compute_used": compress_compute,
                "original_size_mb": item.data_size_mb,
                "compressed_size_mb": compressed_size,
                "size_saved_mb": item.data_size_mb - compressed_size}

    def execute_store(self, item) -> Dict:
        self.storage.allocate(item.data_size_mb)
        return {"action": "store", "size_stored_mb": item.data_size_mb}

    def execute_transmit(self, item) -> Dict:
        transmit_energy = item.energy_cost_wh * 0.5
        self.downlink.transmit(item.data_size_mb, self._step_seconds)
        self.battery.consume(transmit_energy)
        # Release storage if data was stored
        self.storage.release(item.data_size_mb)
        return {"action": "transmit", "size_transmitted_mb": item.data_size_mb,
                "energy_used": transmit_energy}

    def execute_defer(self, item) -> Dict:
        # No resource cost — just hold
        return {"action": "defer"}

    def execute_downgrade(self, item) -> Dict:
        # Downgrade reduces mission value and urgency by 30%, no resource cost
        return {"action": "downgrade",
                "mission_value_before": item.mission_value,
                "urgency_before": item.urgency}

    def execute_summarize(self, item) -> Dict:
        summary_energy = item.energy_cost_wh * 0.2
        summary_compute = item.processing_cost * 0.3
        summary_size = item.data_size_mb * 0.1
        self.battery.consume(summary_energy)
        self.compute.add_load(summary_compute)
        self.storage.allocate(summary_size)
        # Release original storage if previously stored
        self.storage.release(item.data_size_mb)
        return {"action": "summarize",
                "original_size_mb": item.data_size_mb,
                "summary_size_mb": summary_size,
                "energy_used": summary_energy,
                "compute_used": summary_compute}

    def execute_discard(self, item) -> Dict:
        # Release storage if allocated
        self.storage.release(item.data_size_mb)
        return {"action": "discard", "size_released_mb": item.data_size_mb}

    # ------------------------------------------------------------------
    # Snapshot
    # ------------------------------------------------------------------

    def snapshot(self) -> Dict:
        s = {}
        s.update(self.storage.snapshot())
        s.update(self.battery.snapshot())
        s.update(self.compute.snapshot())
        s.update(self.downlink.snapshot())
        return s

    def pressure_flags(self) -> Dict[str, bool]:
        return {
            "storage_pressure": self.storage.pressure in ("medium", "high", "critical"),
            "battery_low": self.battery.level_pct < (self.battery.safety_reserve_pct + 15),
            "compute_high": self.compute.utilization_pct > 80,
        }
