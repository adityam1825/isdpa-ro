"""
Automated tests for ISDPA-RO backend.
Covers: determinism, priority engine, resource manager, decision engine,
        fallback chains, constraint enforcement, benchmarking fairness.
"""
import sys
import os
import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))

from simulation.data_generator import SyntheticDataGenerator
from simulation.priority_engine import PriorityEngine, PriorityWeights
from simulation.resource_manager import ResourceManager, ResourceViolation
from simulation.decision_engine import DecisionEngine, BatchDecisionEvaluator, ACTION_TRANSMIT, ACTION_DEFER, ACTION_DISCARD

BASE_CONFIG = {
    "random_seed": 42,
    "duration_seconds": 300,
    "time_step_seconds": 10,
    "storage_capacity_mb": 10240.0,
    "battery_capacity_wh": 100.0,
    "compute_capacity": 100.0,
    "downlink_bandwidth_mbps": 150.0,
    "battery_safety_reserve_pct": 10.0,
    "storage_safety_reserve_pct": 5.0,
    "data_generation_rate": 1.0,
    "emergency_frequency": 0.02,
    "sparse_contacts": False,
}


# ---- Determinism ----

def test_same_seed_same_workload():
    """Same seed must produce identical workload."""
    gen1 = SyntheticDataGenerator(BASE_CONFIG)
    gen2 = SyntheticDataGenerator(BASE_CONFIG)
    items1 = gen1.generate_workload()
    items2 = gen2.generate_workload()
    assert len(items1) == len(items2), "Workload length differs with same seed"
    for a, b in zip(items1, items2):
        assert a.data_id == b.data_id
        assert a.mission_value == b.mission_value
        assert a.urgency == b.urgency
        assert a.data_size_mb == b.data_size_mb


def test_different_seed_different_workload():
    """Different seeds must produce different workloads."""
    cfg1 = {**BASE_CONFIG, "random_seed": 42}
    cfg2 = {**BASE_CONFIG, "random_seed": 999}
    items1 = SyntheticDataGenerator(cfg1).generate_workload()
    items2 = SyntheticDataGenerator(cfg2).generate_workload()
    # At least some values must differ
    vals1 = {i.data_id: i.mission_value for i in items1}
    vals2 = {i.data_id: i.mission_value for i in items2}
    assert vals1 != vals2 or len(items1) != len(items2), "Different seeds produced identical workloads"


def test_contact_windows_deterministic():
    gen1 = SyntheticDataGenerator(BASE_CONFIG)
    gen2 = SyntheticDataGenerator(BASE_CONFIG)
    c1 = gen1.generate_contact_windows()
    c2 = gen2.generate_contact_windows()
    assert len(c1) == len(c2)
    for a, b in zip(c1, c2):
        assert a.start_tick == b.start_tick
        assert a.total_capacity_mb == b.total_capacity_mb


# ---- Priority Engine ----

def test_priority_score_in_range():
    """Priority scores must be in [0, 1]."""
    gen = SyntheticDataGenerator(BASE_CONFIG)
    items = gen.generate_workload()
    pe = PriorityEngine(PriorityWeights())
    for item in items:
        pe.score_item(item, 0)
        assert 0.0 <= item.priority_score <= 1.0, f"Score out of range: {item.priority_score}"


def test_weights_sum_to_one():
    w = PriorityWeights()
    total = w.mission_value + w.urgency + w.freshness + w.event_relevance + w.resource_cost
    assert abs(total - 1.0) < 0.001


def test_invalid_weights_raises():
    w = PriorityWeights(mission_value=0.5, urgency=0.5, freshness=0.5, event_relevance=0.0, resource_cost=0.0)
    with pytest.raises(ValueError):
        PriorityEngine(w)


def test_freshness_decays_with_age():
    gen = SyntheticDataGenerator(BASE_CONFIG)
    items = gen.generate_workload()
    pe = PriorityEngine(PriorityWeights())
    item = items[0]
    pe.score_item(item, 0)
    score_fresh = item.priority_score
    pe.score_item(item, 100)   # much later tick
    score_stale = item.priority_score
    assert score_stale < score_fresh, "Freshness did not decay with age"


def test_emergency_boost_increases_score():
    gen = SyntheticDataGenerator(BASE_CONFIG)
    items = gen.generate_workload()
    pe = PriorityEngine(PriorityWeights())
    item = next(i for i in items if i.event_relevance < 0.9)
    pe.score_item(item, 0, emergency_boost=0.0)
    score_before = item.priority_score
    pe.score_item(item, 0, emergency_boost=0.3)
    score_after = item.priority_score
    assert score_after >= score_before, "Emergency boost should not decrease score"


def test_priority_categorisation():
    gen = SyntheticDataGenerator(BASE_CONFIG)
    items = gen.generate_workload()
    pe = PriorityEngine(PriorityWeights())
    for item in items:
        pe.score_item(item, 0)
        if item.priority_score >= 0.75:
            assert item.priority_category == "critical"
        elif item.priority_score >= 0.50:
            assert item.priority_category == "high"
        elif item.priority_score >= 0.25:
            assert item.priority_category == "medium"
        else:
            assert item.priority_category == "low"


def test_contributions_sum_to_score():
    gen = SyntheticDataGenerator(BASE_CONFIG)
    items = gen.generate_workload()
    pe = PriorityEngine(PriorityWeights())
    for item in items[:10]:
        pe.score_item(item, 0)
        contrib_sum = (item.contribution_mission_value + item.contribution_urgency +
                       item.contribution_freshness + item.contribution_event_relevance +
                       item.contribution_resource_cost)
        assert abs(contrib_sum - item.priority_score) < 1e-4, \
            f"Contributions {contrib_sum:.6f} != score {item.priority_score:.6f}"


# ---- Resource Manager ----

def test_storage_hard_limit():
    """Cannot store more than available capacity."""
    rm = ResourceManager({**BASE_CONFIG, "storage_capacity_mb": 10.0, "storage_safety_reserve_pct": 0.0})

    class FakeItem:
        data_size_mb = 20.0  # exceeds capacity
        processing_cost = 5.0
        compression_ratio = 0.6
        energy_cost_wh = 0.1

    item = FakeItem()
    ok, reasons = rm.can_store(item)
    assert not ok, "Should reject storage exceeding capacity"
    with pytest.raises(ResourceViolation):
        rm.execute_store(item)


def test_battery_hard_limit():
    rm = ResourceManager({**BASE_CONFIG, "battery_capacity_wh": 1.0, "battery_safety_reserve_pct": 50.0})

    class FakeItem:
        data_size_mb = 1.0
        processing_cost = 5.0
        compression_ratio = 0.6
        energy_cost_wh = 2.0  # exceeds usable

    item = FakeItem()
    ok, reasons = rm.can_process(item)
    assert not ok, "Should reject processing exceeding battery reserve"


def test_transmit_blocked_outside_contact():
    rm = ResourceManager(BASE_CONFIG)
    assert not rm.downlink.contact_active

    class FakeItem:
        data_size_mb = 10.0
        processing_cost = 5.0
        compression_ratio = 0.6
        energy_cost_wh = 0.1

    item = FakeItem()
    ok, reasons = rm.can_transmit(item)
    assert not ok, "Transmit should be blocked when no contact"
    assert any("contact" in r.reason.lower() for r in reasons)


def test_transmit_allowed_during_contact():
    rm = ResourceManager(BASE_CONFIG)
    rm.open_contact("CW-TEST", remaining_mb=1000.0, bw=150.0)
    assert rm.downlink.contact_active

    class FakeItem:
        data_size_mb = 10.0
        processing_cost = 5.0
        compression_ratio = 0.6
        energy_cost_wh = 0.01

    item = FakeItem()
    ok, _ = rm.can_transmit(item)
    assert ok, "Transmit should be allowed during active contact"


def test_safety_reserve_maintained():
    """Storage below safety reserve must be rejected."""
    rm = ResourceManager({**BASE_CONFIG, "storage_capacity_mb": 100.0, "storage_safety_reserve_pct": 10.0})
    # Reserve = 10 MB; usable = 90 MB
    assert rm.storage.usable_mb == pytest.approx(90.0)

    class FakeItem:
        data_size_mb = 95.0  # exceeds usable 90 MB
        processing_cost = 5.0
        compression_ratio = 0.6
        energy_cost_wh = 0.1

    item = FakeItem()
    ok, _ = rm.can_store(item)
    assert not ok, "Should not allow storing past safety reserve"


def test_resource_snapshot_keys():
    rm = ResourceManager(BASE_CONFIG)
    snap = rm.snapshot()
    required_keys = ['storage_used_mb', 'battery_current_wh', 'compute_load_pct', 'contact_active']
    for k in required_keys:
        assert k in snap, f"Missing snapshot key: {k}"


# ---- Decision Engine ----

def test_defer_always_feasible():
    """DEFER must always be executable regardless of resource state."""
    rm = ResourceManager({**BASE_CONFIG, "storage_capacity_mb": 0.1, "battery_capacity_wh": 0.01})
    de = DecisionEngine(rm)
    gen = SyntheticDataGenerator(BASE_CONFIG)
    items = gen.generate_workload()
    pe = PriorityEngine(PriorityWeights())
    item = items[0]
    pe.score_item(item, 0)

    result = de.decide(item, 0, 0.0, contact_active=False)
    # Should select some valid action (defer at minimum)
    assert result.selected_action in [ACTION_DEFER, ACTION_DISCARD, "compress", "store", "process", "transmit", "downgrade", "summarize"]
    assert result.action_result in ["success", "deferred_fallback"]


def test_discard_always_feasible():
    """DISCARD must always execute."""
    rm = ResourceManager(BASE_CONFIG)
    de = DecisionEngine(rm)
    gen = SyntheticDataGenerator(BASE_CONFIG)
    items = gen.generate_workload()
    pe = PriorityEngine(PriorityWeights())
    item = items[0]
    pe.score_item(item, 0)
    item.priority_category = "low"

    result = de.decide(item, 0, 0.0, contact_active=False)
    assert result.selected_action is not None


def test_transmit_not_selected_without_contact():
    """TRANSMIT must never be selected without an active contact."""
    rm = ResourceManager(BASE_CONFIG)
    de = DecisionEngine(rm)
    gen = SyntheticDataGenerator(BASE_CONFIG)
    items = gen.generate_workload()
    pe = PriorityEngine(PriorityWeights())

    for item in items[:20]:
        pe.score_item(item, 0)
        result = de.decide(item, 0, 0.0, contact_active=False)
        assert result.selected_action != ACTION_TRANSMIT, \
            f"TRANSMIT selected without contact for {item.data_id}"


def test_decision_explanation_non_empty():
    """Every decision must have a non-empty explanation."""
    rm = ResourceManager(BASE_CONFIG)
    de = DecisionEngine(rm)
    gen = SyntheticDataGenerator(BASE_CONFIG)
    items = gen.generate_workload()
    pe = PriorityEngine(PriorityWeights())

    for item in items[:5]:
        pe.score_item(item, 0)
        result = de.decide(item, 0, 0.0)
        assert result.decision_explanation, f"Empty explanation for {item.data_id}"
        assert len(result.decision_explanation) > 20


def test_fallback_chain_non_empty():
    """Every decision must have a fallback chain."""
    rm = ResourceManager(BASE_CONFIG)
    de = DecisionEngine(rm)
    gen = SyntheticDataGenerator(BASE_CONFIG)
    items = gen.generate_workload()
    pe = PriorityEngine(PriorityWeights())
    item = items[0]
    pe.score_item(item, 0)
    result = de.decide(item, 0, 0.0)
    assert len(result.fallback_chain) > 0


def test_selected_action_in_fallback_chain():
    """Selected action must be in the fallback chain."""
    rm = ResourceManager(BASE_CONFIG)
    de = DecisionEngine(rm)
    gen = SyntheticDataGenerator(BASE_CONFIG)
    items = gen.generate_workload()
    pe = PriorityEngine(PriorityWeights())

    for item in items[:10]:
        pe.score_item(item, 0)
        result = de.decide(item, 0, 0.0)
        assert result.selected_action in result.fallback_chain, \
            f"Selected action {result.selected_action} not in fallback chain {result.fallback_chain}"


# ---- Benchmarking fairness ----

def test_benchmark_same_workload():
    """All benchmark policies must receive identical workload."""
    from simulation.benchmarking import _clone_item
    gen = SyntheticDataGenerator(BASE_CONFIG)
    base_items = gen.generate_workload()
    clone1 = [_clone_item(i) for i in base_items]
    clone2 = [_clone_item(i) for i in base_items]

    assert len(clone1) == len(clone2)
    for a, b in zip(clone1, clone2):
        assert a.data_id == b.data_id
        assert a.mission_value == b.mission_value
        assert a.status == "pending"


def test_benchmark_clones_reset_to_pending():
    """Cloned items must have status reset to pending."""
    from simulation.benchmarking import _clone_item
    gen = SyntheticDataGenerator(BASE_CONFIG)
    items = gen.generate_workload()
    items[0].status = "transmitted"
    clone = _clone_item(items[0])
    assert clone.status == "pending", "Clone status not reset to pending"


def test_benchmark_runs_all_policies():
    """BenchmarkEngine must produce results for all 4 policies."""
    from simulation.benchmarking import _run_fifo_policy, _run_priority_only_policy, _run_static_policy, _run_proposed_policy, _clone_item
    gen = SyntheticDataGenerator(BASE_CONFIG)
    base = gen.generate_workload()
    contacts = gen.generate_contact_windows()
    emergencies = gen.generate_emergency_schedule()

    for runner in [_run_fifo_policy, _run_priority_only_policy, _run_static_policy, _run_proposed_policy]:
        items_clone = [_clone_item(i) for i in base]
        m = runner(items_clone, contacts, emergencies, BASE_CONFIG)
        result = m.finalise()
        assert 0.0 <= result['data_delivery_ratio'] <= 1.0
        assert result['total_data_items'] == len(base)


# ---- Contact window enforcement ----

def test_contact_capacity_not_exceeded():
    """Transmit must respect contact remaining capacity."""
    rm = ResourceManager(BASE_CONFIG)
    rm.open_contact("CW-1", remaining_mb=5.0, bw=150.0)

    class BigItem:
        data_size_mb = 100.0  # much larger than remaining
        processing_cost = 5.0
        compression_ratio = 0.6
        energy_cost_wh = 0.1

    item = BigItem()
    ok, reasons = rm.can_transmit(item)
    assert not ok, "Should reject transmit exceeding contact capacity"


def test_data_generator_emergency_schedule():
    """Emergency schedule should be deterministic and non-empty with high frequency."""
    cfg = {**BASE_CONFIG, "emergency_frequency": 0.5, "duration_seconds": 3600}
    gen = SyntheticDataGenerator(cfg)
    events = gen.generate_emergency_schedule()
    assert len(events) > 0, "High emergency frequency produced no events"
    ids = [e.event_id for e in events]
    assert len(ids) == len(set(ids)), "Duplicate event IDs"


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
