#!/usr/bin/env python3
"""
GRIDBRAIN Wokwi Serial & Telemetry Bridge
Connects Wokwi ESP32-S3 Serial Output directly to the GridBrain Web Application.

Usage examples:
  1. From a Serial COM Port (e.g. COM3 or /dev/ttyUSB0):
     python wokwi_bridge.py --port COM3 --baud 115200

  2. Piped from Wokwi CLI or Serial Monitor:
     wokwi-cli . | python wokwi_bridge.py --stdin

  3. Test with Mock Telemetry Generator:
     python wokwi_bridge.py --demo
"""

import argparse
import json
import math
import sys
import time
import urllib.request
import urllib.error

API_URL = "http://127.0.0.1:8000/api/simulation/telemetry"


def post_telemetry(payload: dict):
    try:
        data = json.dumps(payload).encode("utf-8")
        req = urllib.request.Request(
            API_URL,
            data=data,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=1.0) as res:
            pass
    except urllib.error.URLError:
        print("[BRIDGE WARNING] GridBrain backend at 127.0.0.1:8000 is not reachable.")
    except Exception as e:
        print(f"[BRIDGE ERROR] Failed to send telemetry: {e}")


def process_line(line: str):
    line = line.strip()
    if not line or not line.startswith("{") or not line.endswith("}"):
        return

    try:
        record = json.loads(line)
        rec_type = record.get("type")
        if rec_type in ["node_telemetry", "system_summary"]:
            post_telemetry(record)
            if rec_type == "system_summary":
                print(
                    f"[WOKWI SYNC] Grid: {record.get('grid_condition')} | "
                    f"Gen: {record.get('available_generation_w')}W | "
                    f"Req: {record.get('total_requested_demand_w')}W | "
                    f"Surplus: {record.get('surplus_w')}W"
                )
    except json.JSONDecodeError:
        pass


def run_serial(port: str, baud: int):
    try:
        import serial
    except ImportError:
        print("Error: pyserial not installed. Run 'pip install pyserial'")
        sys.exit(1)

    print(f"[*] Opening serial port {port} at {baud} baud...")
    ser = serial.Serial(port, baud, timeout=1)
    print(f"[✓] Connected to Wokwi hardware stream on {port}. Streaming to {API_URL}...")

    while True:
        try:
            raw = ser.readline()
            if raw:
                process_line(raw.decode("utf-8", errors="ignore"))
        except KeyboardInterrupt:
            print("\nBridge stopped by user.")
            break
        except Exception as e:
            print(f"[ERROR] Serial read error: {e}")
            time.sleep(1)


def run_stdin():
    print(f"[*] Listening for Wokwi JSON stream from STDIN -> Forwarding to {API_URL}...")
    for line in sys.stdin:
        process_line(line)


def run_demo():
    print(f"[*] Running Wokwi Mock Generator -> Streaming to {API_URL}...")
    seq = 1
    t0 = time.time()
    while True:
        elapsed = time.time() - t0
        # Simulate Solar Potentiometer
        solar_cur = round(16.0 + math.sin(elapsed / 5.0) * 3.0, 2)
        solar_volt = 240.0
        gen_w = round(solar_cur * solar_volt, 1)

        # Simulate Hospital Potentiometer
        hosp_cur = 4.2
        hosp_volt = 230.0
        hosp_w = round(hosp_cur * hosp_volt, 1)

        # Simulate Residential Potentiometer
        resi_cur = round(6.0 + math.cos(elapsed / 4.0) * 1.5, 2)
        resi_volt = 230.0
        resi_w = round(resi_cur * resi_volt, 1)

        # Hospital telemetry
        post_telemetry({
            "schema_version": 1,
            "type": "node_telemetry",
            "source": "simulation",
            "timestamp_ms": int(elapsed * 1000),
            "sequence": seq,
            "node_id": "hospital",
            "requested_current_a": hosp_cur,
            "current_a": hosp_cur,
            "voltage_v": hosp_volt,
            "requested_power_w": hosp_w,
            "effective_power_w": hosp_w,
            "load_state": "ON",
            "status": "ONLINE",
            "provenance": "simulated_input",
        })
        seq += 1

        # Residential telemetry
        post_telemetry({
            "schema_version": 1,
            "type": "node_telemetry",
            "source": "simulation",
            "timestamp_ms": int(elapsed * 1000),
            "sequence": seq,
            "node_id": "residential",
            "requested_current_a": resi_cur,
            "current_a": resi_cur,
            "voltage_v": resi_volt,
            "requested_power_w": resi_w,
            "effective_power_w": resi_w,
            "load_state": "ON",
            "status": "ONLINE",
            "provenance": "simulated_input",
        })
        seq += 1

        # Solar Farm telemetry
        post_telemetry({
            "schema_version": 1,
            "type": "node_telemetry",
            "source": "simulation",
            "timestamp_ms": int(elapsed * 1000),
            "sequence": seq,
            "node_id": "solar_farm",
            "requested_current_a": solar_cur,
            "current_a": solar_cur,
            "voltage_v": solar_volt,
            "requested_power_w": gen_w,
            "effective_power_w": gen_w,
            "load_state": "ON",
            "status": "ONLINE",
            "provenance": "simulated_input",
        })
        seq += 1

        # Summary
        req_demand = hosp_w + resi_w + 1200.0 + 1900.0
        surplus = max(0.0, gen_w - req_demand)
        deficit = max(0.0, req_demand - gen_w)
        post_telemetry({
            "schema_version": 1,
            "type": "system_summary",
            "source": "simulation",
            "timestamp_ms": int(elapsed * 1000),
            "sequence": seq,
            "grid_condition": "NORMAL" if surplus > 0 else "WARNING",
            "available_generation_w": gen_w,
            "total_requested_demand_w": req_demand,
            "total_effective_demand_w": req_demand if surplus > 0 else (req_demand - resi_w),
            "surplus_w": surplus,
            "deficit_w": deficit,
            "shed_loads_count": 0 if surplus > 0 else 1,
            "active_faults_count": 0,
            "alert": "NONE" if surplus > 0 else "LOAD_SHED_ACTIVE",
        })
        seq += 1

        print(f"[DEMO STREAM] Gen: {gen_w}W | Hospital: {hosp_w}W | Residential: {resi_w}W")
        time.sleep(1.0)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="GRIDBRAIN Wokwi Telemetry Bridge")
    parser.add_argument("--port", help="Serial COM port (e.g. COM3 or /dev/ttyUSB0)")
    parser.add_argument("--baud", type=int, default=115200, help="Baud rate (default 115200)")
    parser.add_argument("--stdin", action="store_true", help="Read JSON stream from STDIN")
    parser.add_argument("--demo", action="store_true", help="Run local mock generator for testing")

    args = parser.parse_args()

    if args.port:
        run_serial(args.port, args.baud)
    elif args.stdin:
        run_stdin()
    elif args.demo:
        run_demo()
    else:
        parser.print_help()
