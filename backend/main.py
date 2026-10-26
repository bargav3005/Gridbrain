from datetime import datetime, timezone
import math
import random
from time import time
from typing import Any, Dict, List, Optional

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

app = FastAPI(
    title="GridBrain Advisory & Control API",
    description="Resilient microgrid energy management system with 3 Hardware nodes, 5 Simulation nodes, and 3 Demo scenarios.",
    version="2.3.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
        "*"
    ],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


def current_iso_time(epoch: Optional[float] = None) -> str:
    return datetime.fromtimestamp(
        time() if epoch is None else epoch,
        timezone.utc,
    ).isoformat()


# ---------------------------------------------------------
# Payloads
# ---------------------------------------------------------

class WokwiPotsPayload(BaseModel):
    pot_node1_cur: Optional[float] = None
    pot_node1_volt: Optional[float] = None
    pot_node2_cur: Optional[float] = None
    pot_node2_volt: Optional[float] = None
    pot_node3_cur: Optional[float] = None
    pot_node3_volt: Optional[float] = None
    pot_node4_cur: Optional[float] = None
    pot_node4_volt: Optional[float] = None
    pot_node5_cur: Optional[float] = None
    pot_node5_volt: Optional[float] = None


class WokwiCommandPayload(BaseModel):
    command: str


class ModePayload(BaseModel):
    mode: str = Field(..., description="'hardware' | 'simulation' | 'demo'")


class DemoScenarioPayload(BaseModel):
    scenario: str = Field(..., description="'normal' | 'surge' | 'isolation'")


class HardwareTelemetryPayload(BaseModel):
    node_id: str
    current: Optional[float] = None
    voltage: Optional[float] = None
    power: Optional[float] = None
    load_state: Optional[str] = None
    anomaly_score: Optional[float] = None


# ---------------------------------------------------------
# Trend Helpers
# ---------------------------------------------------------

def generate_initial_history(base_current: float, base_power: float, base_voltage: float = 230.0) -> List[Dict[str, Any]]:
    history = []
    now = int(time())
    for i in range(15, 0, -1):
        t = now - (i * 2)
        variance = math.sin(i * 0.7) * 0.4
        history.append({
            "time": datetime.fromtimestamp(t, timezone.utc).strftime("%H:%M:%S"),
            "current": round(max(0.1, base_current + variance), 2),
            "power": round(max(0.2, base_power + (variance * 1.8)), 2),
            "voltage": round(base_voltage + (math.cos(i) * 1.5), 1),
        })
    return history


def generate_stepped_history(before_c: float, after_c: float, before_p: float, after_p: float, before_v: float, after_v: float) -> List[Dict[str, Any]]:
    """Creates a clear before-and-after trend progression to visually highlight scenario impact."""
    history = []
    now = int(time())
    for i in range(15, 0, -1):
        t = now - (i * 2)
        # First 8 points are baseline 'before', last 7 points show the scenario impact
        is_after = i <= 7
        c = after_c if is_after else before_c
        p = after_p if is_after else before_p
        v = after_v if is_after else before_v
        variance = math.sin(i * 0.5) * 0.2 if is_after else math.sin(i * 0.7) * 0.3
        history.append({
            "time": datetime.fromtimestamp(t, timezone.utc).strftime("%H:%M:%S"),
            "current": round(max(0.0, c + variance), 2),
            "power": round(max(0.0, p + (variance * 1.5)), 2),
            "voltage": round(v + math.cos(i) * 0.8, 1),
        })
    return history


def update_node_history(node: Dict[str, Any], current_val: float, power_val: float, voltage_val: float):
    now_str = datetime.now(timezone.utc).strftime("%H:%M:%S")
    history = node.get("history", [])
    history.append({
        "time": now_str,
        "current": round(current_val, 2),
        "power": round(power_val, 2),
        "voltage": round(voltage_val, 1),
    })
    if len(history) > 20:
        history.pop(0)
    node["history"] = history


# ---------------------------------------------------------
# Node Dictionaries: Hardware, Simulation & Demo
# ---------------------------------------------------------

def create_hardware_nodes() -> Dict[str, Dict[str, Any]]:
    now = time()
    return {
        "hw-1": {
            "id": "hw-1",
            "name": "Node 1 — Central Control Unit",
            "shortName": "Node 1 (Coordinator)",
            "mcu": "ESP32-S3 N16R8",
            "role": "System Coordinator",
            "description": "Receives node measurements, evaluates local energy conditions, applies control policy and distributes commands.",
            "healthPercent": 98.5,
            "status": "online",
            "lastSeen": current_iso_time(now),
            "electrical": {
                "current": 42.5,
                "currentUnit": "A",
                "voltage": 230.2,
                "voltageUnit": "V",
                "power": 9.78,
                "powerUnit": "kW",
                "loadState": "Normal Dispatch",
            },
            "faultAndHealth": {
                "anomalyScore": 3.2,
                "isolationState": "Connected",
                "recoveryState": "Stable",
            },
            "localDecision": {
                "requiredLoad": 9.8,
                "requiredLoadUnit": "kW",
                "assignedPriority": "Priority 1 (Coordinator)",
                "recommendedAction": "Grid balance is optimal. Generation setpoint sustained across active nodes.",
            },
            "specificVisuals": {
                "availableSupply": 48.0,
                "availableSupplyUnit": "kW",
                "totalRequestedDemand": 41.2,
                "totalRequestedDemandUnit": "kW",
                "estimatedDeficit": 0.0,
                "estimatedDeficitUnit": "kW",
                "nodeConnectivity": "3 / 3 Nodes Online",
                "priorityDecisions": "Node 2 critical load prioritised over Node 3 flexible branch",
                "controllerStatus": "Active — Distributed Arbitration Engaged",
            },
            "aiAnalysis": "Coordinator telemetry nominal. Multi-node frequency synchronization locked with zero command drops.",
            "history": generate_initial_history(42.5, 9.78, 230.2),
        },
        "hw-2": {
            "id": "hw-2",
            "name": "Node 2 — Hospital",
            "shortName": "Node 2 (Critical)",
            "mcu": "ESP8266",
            "role": "Critical Loads",
            "description": "Represents essential and flexible critical loads. Reports node status and load state, follows local fallback policy during faults.",
            "healthPercent": 99.1,
            "status": "online",
            "lastSeen": current_iso_time(now),
            "electrical": {
                "current": 24.8,
                "currentUnit": "A",
                "voltage": 229.8,
                "voltageUnit": "V",
                "power": 5.70,
                "powerUnit": "kW",
                "loadState": "Essential & Flexible Active",
            },
            "faultAndHealth": {
                "anomalyScore": 2.1,
                "isolationState": "Connected",
                "recoveryState": "Stable",
            },
            "localDecision": {
                "requiredLoad": 5.7,
                "requiredLoadUnit": "kW",
                "assignedPriority": "Priority 1 (Critical Infrastructure)",
                "recommendedAction": "Uninterrupted power dispatch approved. Emergency backup circuits in hot standby.",
            },
            "specificVisuals": {
                "essentialLoadStatus": "Active (ICU / Life Support)",
                "flexibleLoadStatus": "Active (HVAC / Non-critical pumps)",
                "nodeHealth": "Optimal — 99.1%",
                "lastTelemetryTime": "Sub-second heartbeat (ESP8266 WiFi)",
                "unmetCriticalDemand": 0.0,
            },
            "aiAnalysis": "Critical node telemetry confirms zero unmet demand. Sub-cycle fallback triggers armed and verified.",
            "history": generate_initial_history(24.8, 5.70, 229.8),
        },
        "hw-3": {
            "id": "hw-3",
            "name": "Node 3 — Residential Area",
            "shortName": "Node 3 (Flexible)",
            "mcu": "Arduino Uno + ACS712",
            "role": "Flexible Demand",
            "description": "Configurable residential branch load measured with an ACS712 current sensor. Controls low-voltage demo loads.",
            "healthPercent": 96.0,
            "status": "online",
            "lastSeen": current_iso_time(now),
            "electrical": {
                "current": 16.4,
                "currentUnit": "A",
                "voltage": 228.6,
                "voltageUnit": "V",
                "power": 3.75,
                "powerUnit": "kW",
                "loadState": "Flexible Load Engaged",
            },
            "faultAndHealth": {
                "anomalyScore": 4.5,
                "isolationState": "Connected",
                "recoveryState": "Stable",
            },
            "localDecision": {
                "requiredLoad": 3.75,
                "requiredLoadUnit": "kW",
                "assignedPriority": "Priority 3 (Curtailable Branch)",
                "recommendedAction": "Normal distribution active. Ready for automated load shedding if coordinator detects grid deficit.",
            },
            "specificVisuals": {
                "branchCurrentAcs712": 16.4,
                "estimatedBranchPower": 3.75,
                "flexibleLoadState": "Active (Tier 1 Domestic)",
                "configuredDemand": 4.0,
                "nodeHealth": "Good — 96.0%",
            },
            "aiAnalysis": "ACS712 Hall-effect current sensor reporting clean sinusoidal current profile on residential branch.",
            "history": generate_initial_history(16.4, 3.75, 228.6),
        },
    }


def create_simulation_nodes() -> Dict[str, Dict[str, Any]]:
    now = time()
    return {
        "sim-1": {
            "id": "sim-1",
            "name": "Node 1 — Generation Source",
            "shortName": "Node 1 (Generation)",
            "mcu": "ESP32-S3 (Wokwi ADC1_CH8/9)",
            "role": "Power Supply / Solar Farm",
            "description": "Simulated generation source supplying power into the microgrid bus. Mapped to Wokwi potentiometers 9 and 10.",
            "healthPercent": 99.0,
            "status": "online",
            "lastSeen": current_iso_time(now),
            "electrical": {
                "current": 18.0,
                "currentUnit": "A",
                "voltage": 240.0,
                "voltageUnit": "V",
                "power": 4.32,
                "powerUnit": "kW",
                "loadState": "Active Generation",
            },
            "faultAndHealth": {
                "anomalyScore": 2.0,
                "isolationState": "Connected",
                "recoveryState": "Stable",
            },
            "localDecision": {
                "requiredLoad": 4.32,
                "requiredLoadUnit": "kW",
                "assignedPriority": "Source (Generation)",
                "recommendedAction": "Generation exceeds total effective grid demand. Surplus sustained.",
            },
            "specificVisuals": {
                "availableSupply": 4.32,
                "availableSupplyUnit": "kW",
                "totalRequestedDemand": 5.50,
                "totalRequestedDemandUnit": "kW",
                "estimatedDeficit": 0.0,
                "estimatedDeficitUnit": "kW",
                "nodeConnectivity": "5 / 5 Nodes Simulated",
                "controllerStatus": "Wokwi S3 Grid: NORMAL",
            },
            "aiAnalysis": "Generation source delivering steady 4.32 kW. Potentiometer inputs show clean DC-DC conversion into simulated bus.",
            "history": generate_initial_history(18.0, 4.32, 240.0),
        },
        "sim-2": {
            "id": "sim-2",
            "name": "Node 2 — Critical Load",
            "shortName": "Node 2 (Critical)",
            "mcu": "ESP32-S3 (Wokwi ADC1_CH0/1)",
            "role": "Priority 1 Protected Load",
            "description": "Highest-priority life-critical infrastructure. Protected against automated shedding by firmware policy. Potentiometers 1 and 2.",
            "healthPercent": 99.5,
            "status": "online",
            "lastSeen": current_iso_time(now),
            "electrical": {
                "current": 4.2,
                "currentUnit": "A",
                "voltage": 230.0,
                "voltageUnit": "V",
                "power": 0.97,
                "powerUnit": "kW",
                "loadState": "Protected Active",
            },
            "faultAndHealth": {
                "anomalyScore": 1.8,
                "isolationState": "Connected",
                "recoveryState": "Stable",
            },
            "localDecision": {
                "requiredLoad": 0.97,
                "requiredLoadUnit": "kW",
                "assignedPriority": "Priority 1 (Protected)",
                "recommendedAction": "Protected node 100% powered. Firmware policy prevents automated shedding.",
            },
            "specificVisuals": {
                "essentialLoadStatus": "Active (Priority 1 Protected)",
                "unmetCriticalDemand": 0.0,
                "lastTelemetryTime": "1000ms Wokwi JSON interval",
            },
            "aiAnalysis": "Node 2 telemetry operating within safe limits. Firmware arbitration guarantees priority power lock.",
            "history": generate_initial_history(4.2, 0.97, 230.0),
        },
        "sim-3": {
            "id": "sim-3",
            "name": "Node 3 — Flexible Load 1",
            "shortName": "Node 3 (Flex 1)",
            "mcu": "ESP32-S3 (Wokwi ADC1_CH2/3)",
            "role": "Priority 4 (First Candidate to Shed)",
            "description": "Elastic consumer demand. First candidate for shedding during generation shortfalls. Potentiometers 3 and 4.",
            "healthPercent": 95.0,
            "status": "online",
            "lastSeen": current_iso_time(now),
            "electrical": {
                "current": 6.0,
                "currentUnit": "A",
                "voltage": 230.0,
                "voltageUnit": "V",
                "power": 1.38,
                "powerUnit": "kW",
                "loadState": "Active",
            },
            "faultAndHealth": {
                "anomalyScore": 5.0,
                "isolationState": "Connected",
                "recoveryState": "Stable",
            },
            "localDecision": {
                "requiredLoad": 1.38,
                "requiredLoadUnit": "kW",
                "assignedPriority": "Priority 4 (Shed 1st)",
                "recommendedAction": "Active while generation is sufficient. Ready for immediate shedding during deficits.",
            },
            "specificVisuals": {
                "loadState": "Active (Priority 4)",
                "sheddingHierarchy": "Stage 1 Candidate",
            },
            "aiAnalysis": "Node 3 demand mapped at 1.38 kW. Shedding relay responsive to coordinator capacity directives.",
            "history": generate_initial_history(6.0, 1.38, 230.0),
        },
        "sim-4": {
            "id": "sim-4",
            "name": "Node 4 — Flexible Load 2",
            "shortName": "Node 4 (Flex 2)",
            "mcu": "ESP32-S3 (Wokwi ADC1_CH4/5)",
            "role": "Priority 3 (Second Candidate to Shed)",
            "description": "Noncritical commercial / office demand. Second candidate for shedding if deficits persist. Potentiometers 5 and 6.",
            "healthPercent": 97.0,
            "status": "online",
            "lastSeen": current_iso_time(now),
            "electrical": {
                "current": 5.2,
                "currentUnit": "A",
                "voltage": 230.0,
                "voltageUnit": "V",
                "power": 1.20,
                "powerUnit": "kW",
                "loadState": "Active",
            },
            "faultAndHealth": {
                "anomalyScore": 3.5,
                "isolationState": "Connected",
                "recoveryState": "Stable",
            },
            "localDecision": {
                "requiredLoad": 1.20,
                "requiredLoadUnit": "kW",
                "assignedPriority": "Priority 3 (Shed 2nd)",
                "recommendedAction": "Standard load engaged. Secondary shedding candidate during extended capacity drop.",
            },
            "specificVisuals": {
                "loadState": "Active (Priority 3)",
                "sheddingHierarchy": "Stage 2 Candidate",
            },
            "aiAnalysis": "Node 4 drawing 1.20 kW. Telemetry stable with normal power factor.",
            "history": generate_initial_history(5.2, 1.20, 230.0),
        },
        "sim-5": {
            "id": "sim-5",
            "name": "Node 5 — High-Demand Load",
            "shortName": "Node 5 (High Demand)",
            "mcu": "ESP32-S3 (Wokwi ADC1_CH6/7)",
            "role": "Priority 2 (Third Candidate to Shed)",
            "description": "High-demand industrial load. Shed third when severe capacity deficits occur. Potentiometers 7 and 8.",
            "healthPercent": 98.0,
            "status": "online",
            "lastSeen": current_iso_time(now),
            "electrical": {
                "current": 8.5,
                "currentUnit": "A",
                "voltage": 230.0,
                "voltageUnit": "V",
                "power": 1.96,
                "powerUnit": "kW",
                "loadState": "Active",
            },
            "faultAndHealth": {
                "anomalyScore": 2.8,
                "isolationState": "Connected",
                "recoveryState": "Stable",
            },
            "localDecision": {
                "requiredLoad": 1.96,
                "requiredLoadUnit": "kW",
                "assignedPriority": "Priority 2 (Shed 3rd)",
                "recommendedAction": "High demand feeder energized. High priority retention among non-critical loads.",
            },
            "specificVisuals": {
                "loadState": "Active (Priority 2)",
                "sheddingHierarchy": "Stage 3 Candidate",
            },
            "aiAnalysis": "Heavy industrial load operating nominal at 1.96 kW. High-inertia load filtering active.",
            "history": generate_initial_history(8.5, 1.96, 230.0),
        },
    }


# ---------------------------------------------------------
# Global System State & Predefined Demo Analysis
# ---------------------------------------------------------

PREDEFINED_DEMO_ANALYSIS = {
    "normal": {
        "title": "Normal Operation",
        "subtitle": "No power surges or demand surge",
        "description": "Baseline microgrid operation in equilibrium. Generation capacity comfortably satisfies all active loads with zero power surges or unexpected demand peaks. Bus voltage is balanced at 230 V.",
        "changesInTrends": {
            "balance": "Stable surplus of +38.5 kW across the grid bus.",
            "voltageTrend": "Steady baseline at 230.0 V (± 0.5 V ripple).",
            "currentTrend": "Continuous, harmonic-free currents across all branches.",
            "curtailment": "Zero load shedding. 100% of municipal and critical feeders energized.",
            "protection": "Relays remain in closed nominal state. Anomaly scores under 3%.",
        },
        "advisory": "Nominal equilibrium sustained. Maintain standard generation setpoints and reserve margins.",
    },
    "surge": {
        "title": "Sudden Demand Surge",
        "subtitle": "Power demand surge due to natural calamities or extreme municipal emergency",
        "description": "Catastrophic or emergency event triggers an abrupt surge in demand across the grid. Total demand escalates to 58.5 kW, exceeding generation supply (48.0 kW) by 10.5 kW. Coordinator executes emergency priority shedding.",
        "changesInTrends": {
            "balance": "Grid drops into a severe deficit of -10.5 kW.",
            "voltageTrend": "Bus voltage sags to 218.4 V under extreme inductive load.",
            "currentTrend": "Node 2 (Critical) spikes from 24.8 A to 45.2 A (100% prioritized).",
            "curtailment": "Node 3 (Flexible) is immediately shed (current drops to 0 A) to save critical life-support.",
            "protection": "Harmonic distortion and deficit triggers Stage 1 load shedding defense.",
        },
        "advisory": "CRITICAL SURGE ACTIVE: Node 3 curtailed by solid-state relay. Node 2 critical circuits protected.",
    },
    "isolation": {
        "title": "Faulty Node Isolation",
        "subtitle": "Problem with one node isolated to prevent cascade damage to other nodes",
        "description": "Severe overcurrent/short-circuit occurs on Node 3 (ACS712 current breach). Solid-state circuit breaker trips within 12ms to electrically isolate Node 3, preventing cascade blackout to Node 2 (Hospital) and Node 1.",
        "changesInTrends": {
            "balance": "Surplus stabilizes at +42.3 kW immediately following isolation.",
            "voltageTrend": "Bus voltage rebounds to 230.5 V after faulted branch is detached.",
            "currentTrend": "Node 3 current collapses abruptly to 0.0 A (physical breaker open).",
            "curtailment": "Node 3 isolated. Node 2 and Node 1 remain fully energized and protected.",
            "protection": "Node 3 anomaly score spikes to 98.4%; health drops to 15%. Awaiting manual clear.",
        },
        "advisory": "ELECTRICAL ISOLATION ACTIVE: Faulted branch opened. Peripheral microgrid protected from damage.",
    },
}


class GlobalSystemState:
    def __init__(self):
        self.mode: str = "simulation"
        self.demo_scenario: str = "normal"
        self.hw_nodes = create_hardware_nodes()
        self.sim_nodes = create_simulation_nodes()
        self.demo_nodes = create_hardware_nodes()
        self.events: List[Dict[str, Any]] = []
        self.next_event_id: int = 1

        self.apply_demo_scenario("normal")

    def add_event(self, severity: str, category: str, node_id: Optional[str], message: str) -> Dict[str, Any]:
        evt = {
            "id": self.next_event_id,
            "timestamp": current_iso_time(),
            "severity": severity,
            "category": category,
            "nodeId": node_id,
            "message": message,
        }
        self.next_event_id += 1
        self.events.insert(0, evt)
        if len(self.events) > 50:
            self.events.pop()
        return evt

    def apply_demo_scenario(self, scenario: str):
        self.demo_scenario = scenario
        nodes = self.demo_nodes

        if scenario == "normal":
            # Node 1
            n1 = nodes["hw-1"]
            n1["healthPercent"] = 99.0
            n1["electrical"] = {"current": 42.0, "currentUnit": "A", "voltage": 230.0, "voltageUnit": "V", "power": 9.66, "powerUnit": "kW", "loadState": "Balanced Dispatch"}
            n1["faultAndHealth"] = {"anomalyScore": 2.0, "isolationState": "Connected", "recoveryState": "Stable"}
            n1["localDecision"]["recommendedAction"] = "No power surges or demand surge detected. Grid equilibrium sustained."
            n1["specificVisuals"]["availableSupply"] = 48.0
            n1["specificVisuals"]["totalRequestedDemand"] = 9.5
            n1["specificVisuals"]["estimatedDeficit"] = 0.0
            n1["aiAnalysis"] = "Demo Scenario: Normal Operation. All three nodes operate in optimal electrical balance with zero voltage deviation."
            n1["history"] = generate_initial_history(42.0, 9.66, 230.0)

            # Node 2
            n2 = nodes["hw-2"]
            n2["healthPercent"] = 99.5
            n2["electrical"] = {"current": 24.5, "currentUnit": "A", "voltage": 230.0, "voltageUnit": "V", "power": 5.64, "powerUnit": "kW", "loadState": "Essential & Flexible Active"}
            n2["faultAndHealth"] = {"anomalyScore": 1.5, "isolationState": "Connected", "recoveryState": "Stable"}
            n2["localDecision"]["recommendedAction"] = "Hospital critical circuits fully powered. Backup circuits in standby."
            n2["aiAnalysis"] = "Node 2 telemetry reports normal power consumption. Life-support circuits operating with zero harmonic noise."
            n2["history"] = generate_initial_history(24.5, 5.64, 230.0)

            # Node 3
            n3 = nodes["hw-3"]
            n3["healthPercent"] = 97.0
            n3["electrical"] = {"current": 16.2, "currentUnit": "A", "voltage": 229.5, "voltageUnit": "V", "power": 3.72, "powerUnit": "kW", "loadState": "Flexible Load Engaged"}
            n3["faultAndHealth"] = {"anomalyScore": 3.0, "isolationState": "Connected", "recoveryState": "Stable"}
            n3["localDecision"]["recommendedAction"] = "ACS712 measuring steady current. Flexible branch unconstrained."
            n3["aiAnalysis"] = "Node 3 residential demand operating nominally within scheduled energy allowances."
            n3["history"] = generate_initial_history(16.2, 3.72, 229.5)

            self.add_event("info", "demo", None, "Demo Scenario applied: Normal Operation (No power surges or demand surge).")

        elif scenario == "surge":
            # Node 1
            n1 = nodes["hw-1"]
            n1["healthPercent"] = 78.0
            n1["electrical"] = {"current": 68.4, "currentUnit": "A", "voltage": 218.4, "voltageUnit": "V", "power": 14.94, "powerUnit": "kW", "loadState": "Overload Defense / Curtailment"}
            n1["faultAndHealth"] = {"anomalyScore": 72.0, "isolationState": "Connected", "recoveryState": "In Regulation"}
            n1["localDecision"]["recommendedAction"] = "CRITICAL: Sudden demand surge detected. Curtailing Node 3 to preserve Node 2 Hospital life-support."
            n1["specificVisuals"]["availableSupply"] = 12.0
            n1["specificVisuals"]["totalRequestedDemand"] = 18.5
            n1["specificVisuals"]["estimatedDeficit"] = 6.5
            n1["aiAnalysis"] = "Sudden municipal emergency surge detected! Available reserves overwhelmed; coordinator executes priority load shedding."
            n1["history"] = generate_stepped_history(42.0, 68.4, 9.66, 14.94, 230.0, 218.4)

            # Node 2 (Hospital surges)
            n2 = nodes["hw-2"]
            n2["healthPercent"] = 92.0
            n2["electrical"] = {"current": 45.2, "currentUnit": "A", "voltage": 219.0, "voltageUnit": "V", "power": 9.90, "powerUnit": "kW", "loadState": "Emergency Surge Mode"}
            n2["faultAndHealth"] = {"anomalyScore": 48.0, "isolationState": "Connected", "recoveryState": "Prioritised"}
            n2["localDecision"]["recommendedAction"] = "Emergency critical surge approved. All reserve power routed to hospital medical feeders."
            n2["aiAnalysis"] = "Hospital critical feeders experiencing heavy surge demand. Life-support circuits prioritized and protected."
            n2["history"] = generate_stepped_history(24.5, 45.2, 5.64, 9.90, 230.0, 219.0)

            # Node 3 (Residential shed)
            n3 = nodes["hw-3"]
            n3["healthPercent"] = 68.0
            n3["electrical"] = {"current": 0.0, "currentUnit": "A", "voltage": 217.5, "voltageUnit": "V", "power": 0.0, "powerUnit": "kW", "loadState": "LOAD SHED (Surge Defense)"}
            n3["faultAndHealth"] = {"anomalyScore": 65.0, "isolationState": "Shed (Deficit Defense)", "recoveryState": "Awaiting Grid Relief"}
            n3["localDecision"]["recommendedAction"] = "Node 3 branch current throttled to 0A by Uno relay to prevent total system blackout."
            n3["aiAnalysis"] = "Node 3 power supply shed under automated emergency arbitration to guarantee hospital continuity."
            n3["history"] = generate_stepped_history(16.2, 0.0, 3.72, 0.0, 229.5, 217.5)

            self.add_event("warning", "demo", "hw-1", "Demo Scenario applied: Sudden Demand Surge (Deficit: 6.5 kW, Node 3 Shed).")

        elif scenario == "isolation":
            # Node 1
            n1 = nodes["hw-1"]
            n1["healthPercent"] = 93.0
            n1["electrical"] = {"current": 28.5, "currentUnit": "A", "voltage": 230.5, "voltageUnit": "V", "power": 6.57, "powerUnit": "kW", "loadState": "Post-Isolation Stability"}
            n1["faultAndHealth"] = {"anomalyScore": 18.0, "isolationState": "Connected", "recoveryState": "Stable"}
            n1["localDecision"]["recommendedAction"] = "Node 3 physically isolated due to branch short circuit. Cascade damage prevented; remaining grid stable."
            n1["specificVisuals"]["availableSupply"] = 48.0
            n1["specificVisuals"]["totalRequestedDemand"] = 6.6
            n1["specificVisuals"]["estimatedDeficit"] = 0.0
            n1["aiAnalysis"] = "Faulty Node 3 isolated from AC bus in 12ms. Cascade failure prevented; bus voltage successfully stabilized."
            n1["history"] = generate_stepped_history(42.0, 28.5, 9.66, 6.57, 230.0, 230.5)

            # Node 2
            n2 = nodes["hw-2"]
            n2["healthPercent"] = 99.0
            n2["electrical"] = {"current": 24.8, "currentUnit": "A", "voltage": 230.4, "voltageUnit": "V", "power": 5.71, "powerUnit": "kW", "loadState": "Protected Normal Active"}
            n2["faultAndHealth"] = {"anomalyScore": 2.5, "isolationState": "Connected", "recoveryState": "Stable"}
            n2["localDecision"]["recommendedAction"] = "Bus voltage restored after Node 3 breaker trip. Hospital operation fully shielded from upstream fault."
            n2["aiAnalysis"] = "Node 2 critical infrastructure completely unharmed due to rapid solid-state isolation of Node 3."
            n2["history"] = generate_stepped_history(24.5, 24.8, 5.64, 5.71, 230.0, 230.4)

            # Node 3 (Faulty Isolated)
            n3 = nodes["hw-3"]
            n3["healthPercent"] = 15.0
            n3["electrical"] = {"current": 0.0, "currentUnit": "A", "voltage": 0.0, "voltageUnit": "V", "power": 0.0, "powerUnit": "kW", "loadState": "ISOLATED (Fault Tripped)"}
            n3["faultAndHealth"] = {"anomalyScore": 98.4, "isolationState": "Isolated", "recoveryState": "Awaiting Inspection & Clear"}
            n3["localDecision"]["recommendedAction"] = "ELECTRICAL ISOLATION ACTIVE: Branch breaker opened by Arduino protection circuit. Manual reset required."
            n3["aiAnalysis"] = "CRITICAL FAULT: Overcurrent surge on Node 3 branch. High-speed circuit breaker tripped to protect neighbor nodes."
            n3["history"] = generate_stepped_history(16.2, 0.0, 3.72, 0.0, 229.5, 0.0)

            self.add_event("critical", "demo", "hw-3", "Demo Scenario applied: Faulty Node Isolation (Node 3 isolated).")


state = GlobalSystemState()


# ---------------------------------------------------------
# Dynamic Wokwi Simulation Physics Engine (5 Nodes)
# ---------------------------------------------------------

class WokwiPotentiometers:
    def __init__(self):
        self.pot_node1_cur: float = 18.0
        self.pot_node1_volt: float = 240.0
        self.pot_node2_cur: float = 4.2
        self.pot_node2_volt: float = 230.0
        self.pot_node3_cur: float = 6.0
        self.pot_node3_volt: float = 230.0
        self.pot_node4_cur: float = 5.2
        self.pot_node4_volt: float = 230.0
        self.pot_node5_cur: float = 8.5
        self.pot_node5_volt: float = 230.0
        self.faults: Dict[str, bool] = {"node-1": False, "node-2": False, "node-3": False, "node-4": False, "node-5": False}
        self.load_states: Dict[str, str] = {"node-1": "ON", "node-2": "ON", "node-3": "ON", "node-4": "ON", "node-5": "ON"}
        self.grid_condition: str = "NORMAL"
        self.alert_status: str = "NONE"

    def to_dict(self) -> Dict[str, Any]:
        return {
            "pots": {
                "pot_node1_cur": self.pot_node1_cur, "pot_node1_volt": self.pot_node1_volt,
                "pot_node2_cur": self.pot_node2_cur, "pot_node2_volt": self.pot_node2_volt,
                "pot_node3_cur": self.pot_node3_cur, "pot_node3_volt": self.pot_node3_volt,
                "pot_node4_cur": self.pot_node4_cur, "pot_node4_volt": self.pot_node4_volt,
                "pot_node5_cur": self.pot_node5_cur, "pot_node5_volt": self.pot_node5_volt,
            },
            "faults": self.faults,
            "load_states": self.load_states,
            "grid_condition": self.grid_condition,
        }


wokwi_pots = WokwiPotentiometers()


def evaluate_wokwi_5_nodes():
    pots = wokwi_pots
    gen_w = 0.0 if pots.faults["node-1"] else (pots.pot_node1_cur * pots.pot_node1_volt)
    req_n2 = 0.0 if pots.faults["node-2"] else (pots.pot_node2_cur * pots.pot_node2_volt)
    req_n3 = 0.0 if pots.faults["node-3"] else (pots.pot_node3_cur * pots.pot_node3_volt)
    req_n4 = 0.0 if pots.faults["node-4"] else (pots.pot_node4_cur * pots.pot_node4_volt)
    req_n5 = 0.0 if pots.faults["node-5"] else (pots.pot_node5_cur * pots.pot_node5_volt)
    total_req_w = req_n2 + req_n3 + req_n4 + req_n5

    pots.load_states["node-2"] = "ON" if not pots.faults["node-2"] else "SHED"

    req_for_n5 = req_n2 + req_n5
    pots.load_states["node-5"] = "SHED" if (gen_w < req_for_n5 and gen_w < total_req_w) else ("ON" if not pots.faults["node-5"] else "SHED")

    active_n5 = req_n5 if pots.load_states["node-5"] == "ON" else 0.0
    req_for_n4 = req_n2 + active_n5 + req_n4
    pots.load_states["node-4"] = "SHED" if gen_w < req_for_n4 else ("ON" if not pots.faults["node-4"] else "SHED")

    active_n4 = req_n4 if pots.load_states["node-4"] == "ON" else 0.0
    req_for_n3 = req_n2 + active_n5 + active_n4 + req_n3
    pots.load_states["node-3"] = "SHED" if gen_w < req_for_n3 else ("ON" if not pots.faults["node-3"] else "SHED")

    eff_n2 = req_n2 if pots.load_states["node-2"] == "ON" else 0.0
    eff_n3 = req_n3 if pots.load_states["node-3"] == "ON" else 0.0
    eff_n4 = req_n4 if pots.load_states["node-4"] == "ON" else 0.0
    eff_n5 = req_n5 if pots.load_states["node-5"] == "ON" else 0.0
    total_eff_w = eff_n2 + eff_n3 + eff_n4 + eff_n5

    surplus_w = max(0.0, gen_w - total_eff_w)
    deficit_w = max(0.0, total_eff_w - gen_w)

    if gen_w < req_n2 or pots.faults["node-2"]:
        pots.grid_condition = "CRITICAL"
        pots.alert_status = "CRITICAL_DEFICIT"
    elif pots.load_states["node-3"] == "SHED" or pots.load_states["node-4"] == "SHED" or any(pots.faults.values()):
        pots.grid_condition = "WARNING"
        pots.alert_status = "LOAD_SHED_ACTIVE"
    else:
        pots.grid_condition = "NORMAL"
        pots.alert_status = "NONE"

    nodes = state.sim_nodes
    n1 = nodes["sim-1"]
    n1["electrical"]["current"] = round(pots.pot_node1_cur, 2)
    n1["electrical"]["voltage"] = round(pots.pot_node1_volt, 1)
    n1["electrical"]["power"] = round(gen_w / 1000.0, 2)
    n1["specificVisuals"]["availableSupply"] = round(gen_w / 1000.0, 2)
    n1["specificVisuals"]["totalRequestedDemand"] = round(total_req_w / 1000.0, 2)
    n1["specificVisuals"]["estimatedDeficit"] = round(deficit_w / 1000.0, 2)
    n1["specificVisuals"]["controllerStatus"] = f"Wokwi S3 Grid: {pots.grid_condition}"
    n1["faultAndHealth"]["anomalyScore"] = 90.0 if pots.faults["node-1"] else (50.0 if pots.grid_condition == "CRITICAL" else 2.5)
    n1["healthPercent"] = round(max(5.0, 100.0 - (n1["faultAndHealth"]["anomalyScore"] * 0.95)), 1)
    update_node_history(n1, n1["electrical"]["current"], n1["electrical"]["power"], n1["electrical"]["voltage"])

    n2 = nodes["sim-2"]
    n2["electrical"]["current"] = round(pots.pot_node2_cur if pots.load_states["node-2"] == "ON" else 0.0, 2)
    n2["electrical"]["voltage"] = round(pots.pot_node2_volt, 1)
    n2["electrical"]["power"] = round(eff_n2 / 1000.0, 2)
    n2["localDecision"]["requiredLoad"] = round(req_n2 / 1000.0, 2)
    n2["faultAndHealth"]["isolationState"] = "Isolated" if pots.faults["node-2"] else "Connected"
    n2["faultAndHealth"]["anomalyScore"] = 95.0 if pots.faults["node-2"] else (35.0 if gen_w < req_n2 else 2.0)
    n2["healthPercent"] = round(max(5.0, 100.0 - (n2["faultAndHealth"]["anomalyScore"] * 0.95)), 1)
    update_node_history(n2, n2["electrical"]["current"], n2["electrical"]["power"], n2["electrical"]["voltage"])

    n3 = nodes["sim-3"]
    is_n3_shed = pots.load_states["node-3"] == "SHED" or pots.faults["node-3"]
    n3["electrical"]["current"] = round(0.0 if is_n3_shed else pots.pot_node3_cur, 2)
    n3["electrical"]["voltage"] = round(pots.pot_node3_volt, 1)
    n3["electrical"]["power"] = round(eff_n3 / 1000.0, 2)
    n3["faultAndHealth"]["isolationState"] = "Isolated" if pots.faults["node-3"] else ("Shed" if is_n3_shed else "Connected")
    n3["faultAndHealth"]["anomalyScore"] = 92.0 if pots.faults["node-3"] else (65.0 if is_n3_shed else 4.0)
    n3["healthPercent"] = round(max(10.0, 100.0 - (n3["faultAndHealth"]["anomalyScore"] * 0.9)), 1)
    n3["electrical"]["loadState"] = "MANUAL FAULT" if pots.faults["node-3"] else ("LOAD SHED (Stage 1)" if is_n3_shed else "Active Load")
    update_node_history(n3, n3["electrical"]["current"], n3["electrical"]["power"], n3["electrical"]["voltage"])

    n4 = nodes["sim-4"]
    is_n4_shed = pots.load_states["node-4"] == "SHED" or pots.faults["node-4"]
    n4["electrical"]["current"] = round(0.0 if is_n4_shed else pots.pot_node4_cur, 2)
    n4["electrical"]["voltage"] = round(pots.pot_node4_volt, 1)
    n4["electrical"]["power"] = round(eff_n4 / 1000.0, 2)
    n4["faultAndHealth"]["isolationState"] = "Isolated" if pots.faults["node-4"] else ("Shed" if is_n4_shed else "Connected")
    n4["faultAndHealth"]["anomalyScore"] = 90.0 if pots.faults["node-4"] else (55.0 if is_n4_shed else 3.5)
    n4["healthPercent"] = round(max(10.0, 100.0 - (n4["faultAndHealth"]["anomalyScore"] * 0.9)), 1)
    n4["electrical"]["loadState"] = "MANUAL FAULT" if pots.faults["node-4"] else ("LOAD SHED (Stage 2)" if is_n4_shed else "Active Load")
    update_node_history(n4, n4["electrical"]["current"], n4["electrical"]["power"], n4["electrical"]["voltage"])

    n5 = nodes["sim-5"]
    is_n5_shed = pots.load_states["node-5"] == "SHED" or pots.faults["node-5"]
    n5["electrical"]["current"] = round(0.0 if is_n5_shed else pots.pot_node5_cur, 2)
    n5["electrical"]["voltage"] = round(pots.pot_node5_volt, 1)
    n5["electrical"]["power"] = round(eff_n5 / 1000.0, 2)
    n5["faultAndHealth"]["isolationState"] = "Isolated" if pots.faults["node-5"] else ("Shed" if is_n5_shed else "Connected")
    n5["faultAndHealth"]["anomalyScore"] = 90.0 if pots.faults["node-5"] else (50.0 if is_n5_shed else 3.0)
    n5["healthPercent"] = round(max(10.0, 100.0 - (n5["faultAndHealth"]["anomalyScore"] * 0.9)), 1)
    n5["electrical"]["loadState"] = "MANUAL FAULT" if pots.faults["node-5"] else ("LOAD SHED (Stage 3)" if is_n5_shed else "High Demand Active")
    update_node_history(n5, n5["electrical"]["current"], n5["electrical"]["power"], n5["electrical"]["voltage"])


# ---------------------------------------------------------
# API Endpoints
# ---------------------------------------------------------

@app.get("/api/health")
def health():
    return {
        "status": "online",
        "application": "GridBrain",
        "mode": state.mode,
        "demoScenario": state.demo_scenario,
    }


@app.get("/api/state")
def get_state():
    if state.mode == "simulation":
        evaluate_wokwi_5_nodes()
        nodes_list = list(state.sim_nodes.values())
        total_supply = state.sim_nodes["sim-1"]["electrical"]["power"]
        total_demand = round(sum(n["electrical"]["power"] for n in nodes_list if n["id"] != "sim-1"), 2)
        balance = round(total_supply - total_demand, 2)
        pie_data = [
            {"nodeId": "sim-1", "name": "Node 1 (Generation)", "value": max(0.01, state.sim_nodes["sim-1"]["electrical"]["power"]), "color": "#8b5cf6"},
            {"nodeId": "sim-2", "name": "Node 2 (Critical)", "value": max(0.01, state.sim_nodes["sim-2"]["electrical"]["power"]), "color": "#ef4444"},
            {"nodeId": "sim-3", "name": "Node 3 (Flex 1)", "value": max(0.01, state.sim_nodes["sim-3"]["electrical"]["power"]), "color": "#38bdf8"},
            {"nodeId": "sim-4", "name": "Node 4 (Flex 2)", "value": max(0.01, state.sim_nodes["sim-4"]["electrical"]["power"]), "color": "#10b981"},
            {"nodeId": "sim-5", "name": "Node 5 (High Demand)", "value": max(0.01, state.sim_nodes["sim-5"]["electrical"]["power"]), "color": "#f59e0b"},
        ]
    elif state.mode == "demo":
        nodes_list = list(state.demo_nodes.values())
        total_supply = state.demo_nodes["hw-1"]["specificVisuals"].get("availableSupply", 48.0)
        total_demand = round(sum(n["electrical"]["power"] for n in nodes_list if n["id"] != "hw-1"), 2)
        balance = round(total_supply - total_demand, 2)
        pie_data = [
            {"nodeId": "hw-1", "name": "Node 1 (Coordinator Supply)", "value": max(0.01, state.demo_nodes["hw-1"]["electrical"]["power"]), "color": "#8b5cf6"},
            {"nodeId": "hw-2", "name": "Node 2 (Hospital)", "value": max(0.01, state.demo_nodes["hw-2"]["electrical"]["power"]), "color": "#ef4444"},
            {"nodeId": "hw-3", "name": "Node 3 (Residential)", "value": max(0.01, state.demo_nodes["hw-3"]["electrical"]["power"]), "color": "#38bdf8"},
        ]
    else:
        # Hardware Mode
        nodes_list = list(state.hw_nodes.values())
        total_supply = state.hw_nodes["hw-1"]["specificVisuals"].get("availableSupply", 48.0)
        total_demand = round(sum(n["electrical"]["power"] for n in nodes_list if n["id"] != "hw-1"), 2)
        balance = round(total_supply - total_demand, 2)
        pie_data = [
            {"nodeId": "hw-1", "name": "Node 1 (Coordinator Supply)", "value": max(0.01, state.hw_nodes["hw-1"]["electrical"]["power"]), "color": "#8b5cf6"},
            {"nodeId": "hw-2", "name": "Node 2 (Hospital)", "value": max(0.01, state.hw_nodes["hw-2"]["electrical"]["power"]), "color": "#ef4444"},
            {"nodeId": "hw-3", "name": "Node 3 (Residential)", "value": max(0.01, state.hw_nodes["hw-3"]["electrical"]["power"]), "color": "#38bdf8"},
        ]

    demo_analysis = PREDEFINED_DEMO_ANALYSIS.get(state.demo_scenario, PREDEFINED_DEMO_ANALYSIS["normal"])

    return {
        "timestamp": current_iso_time(),
        "mode": state.mode,
        "demoScenario": state.demo_scenario,
        "demoAnalysis": demo_analysis,
        "balance": balance,
        "totalSupply": total_supply,
        "totalDemand": total_demand,
        "pieData": pie_data,
        "nodes": nodes_list,
        "events": state.events,
        "wokwiPots": wokwi_pots.to_dict(),
    }


@app.post("/api/mode")
def set_mode(payload: ModePayload):
    if payload.mode not in ["hardware", "simulation", "demo"]:
        raise HTTPException(status_code=400, detail="Invalid mode")
    state.mode = payload.mode
    if payload.mode == "demo":
        state.apply_demo_scenario(state.demo_scenario)
    return get_state()


@app.post("/api/demo/scenario")
def set_demo_scenario(payload: DemoScenarioPayload):
    valid = ["normal", "surge", "isolation"]
    if payload.scenario not in valid:
        raise HTTPException(status_code=400, detail=f"Scenario must be one of {valid}")
    state.mode = "demo"
    state.apply_demo_scenario(payload.scenario)
    return get_state()


@app.post("/api/simulation/wokwi-pots")
def update_wokwi_pots(payload: WokwiPotsPayload):
    p = wokwi_pots
    if payload.pot_node1_cur is not None: p.pot_node1_cur = payload.pot_node1_cur
    if payload.pot_node1_volt is not None: p.pot_node1_volt = payload.pot_node1_volt
    if payload.pot_node2_cur is not None: p.pot_node2_cur = payload.pot_node2_cur
    if payload.pot_node2_volt is not None: p.pot_node2_volt = payload.pot_node2_volt
    if payload.pot_node3_cur is not None: p.pot_node3_cur = payload.pot_node3_cur
    if payload.pot_node3_volt is not None: p.pot_node3_volt = payload.pot_node3_volt
    if payload.pot_node4_cur is not None: p.pot_node4_cur = payload.pot_node4_cur
    if payload.pot_node4_volt is not None: p.pot_node4_volt = payload.pot_node4_volt
    if payload.pot_node5_cur is not None: p.pot_node5_cur = payload.pot_node5_cur
    if payload.pot_node5_volt is not None: p.pot_node5_volt = payload.pot_node5_volt
    evaluate_wokwi_5_nodes()
    return get_state()


@app.post("/api/simulation/wokwi-command")
def execute_wokwi_command(payload: WokwiCommandPayload):
    cmd = payload.command.strip().upper()
    parts = cmd.split()
    if not parts:
        raise HTTPException(status_code=400, detail="Empty command")
    verb = parts[0]
    target = parts[1].lower() if len(parts) > 1 else ""

    alias_map = {
        "node1": "node-1", "node-1": "node-1", "solar_farm": "node-1",
        "node2": "node-2", "node-2": "node-2", "hospital": "node-2",
        "node3": "node-3", "node-3": "node-3", "residential": "node-3",
        "node4": "node-4", "node-4": "node-4", "commercial": "node-4",
        "node5": "node-5", "node-5": "node-5", "industrial": "node-5",
    }

    if verb == "FAULT":
        k = alias_map.get(target)
        if k and k in wokwi_pots.faults:
            wokwi_pots.faults[k] = True
            evaluate_wokwi_5_nodes()
            return {"status": "OK", "state": get_state()}
        raise HTTPException(status_code=400, detail="Unknown node")
    elif verb == "RECOVER":
        k = alias_map.get(target)
        if k and k in wokwi_pots.faults:
            wokwi_pots.faults[k] = False
            evaluate_wokwi_5_nodes()
            return {"status": "OK", "state": get_state()}
        raise HTTPException(status_code=400, detail="Unknown node")
    elif verb == "RESET":
        wokwi_pots.__init__()
        evaluate_wokwi_5_nodes()
        return {"status": "OK", "state": get_state()}
    raise HTTPException(status_code=400, detail="Unknown command")


@app.post("/api/hardware/telemetry")
def ingest_hardware_telemetry(payload: HardwareTelemetryPayload):
    if payload.node_id not in state.hw_nodes:
        raise HTTPException(status_code=400, detail="Invalid node id")
    node = state.hw_nodes[payload.node_id]
    if payload.current is not None: node["electrical"]["current"] = payload.current
    if payload.voltage is not None: node["electrical"]["voltage"] = payload.voltage
    if payload.power is not None: node["electrical"]["power"] = payload.power
    if payload.load_state is not None: node["electrical"]["loadState"] = payload.load_state
    if payload.anomaly_score is not None: node["faultAndHealth"]["anomalyScore"] = payload.anomaly_score
    update_node_history(node, node["electrical"]["current"], node["electrical"]["power"], node["electrical"]["voltage"])
    return {"status": "ok", "mode": "hardware", "nodeId": payload.node_id}


@app.post("/api/reset")
def reset_all():
    global state, wokwi_pots
    wokwi_pots = WokwiPotentiometers()
    state = GlobalSystemState()
    return get_state()
