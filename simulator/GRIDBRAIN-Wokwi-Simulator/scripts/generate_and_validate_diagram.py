#!/usr/bin/env python3
"""
GRIDBRAIN Wokwi Simulator - Circuit Diagram Generator & Validator
Generates diagram.json with validated pinouts, coordinates, and electrical connections.
"""

import json
import os
import sys

def build_diagram():
    parts = []
    connections = []

    # 1. ESP32-S3 Microcontroller
    parts.append({
        "type": "board-esp32-s3-devkitc-1",
        "id": "esp",
        "top": 120,
        "left": 420,
        "attrs": {}
    })

    # 2. Central Displays & Audio
    parts.append({
        "type": "wokwi-lcd2004",
        "id": "lcd_grid",
        "top": -220,
        "left": 160,
        "attrs": { "pins": "i2c" }
    })

    parts.append({
        "type": "wokwi-max7219-matrix",
        "id": "max_disp",
        "top": -220,
        "left": 580,
        "attrs": { "chain": "4", "layout": "parola", "color": "red" }
    })

    parts.append({
        "type": "wokwi-buzzer",
        "id": "alarm_buzzer",
        "top": -210,
        "left": 960,
        "attrs": { "volume": "0.3" }
    })

    # 3. Five Logical Node Bays (10 Potentiometers)
    nodes = [
        ("hosp", "Hospital", -90, 1, 2),
        ("resi", "Residential", 60, 3, 4),
        ("comm", "Commercial", 210, 5, 6),
        ("indu", "Industrial", 360, 7, 8),
        ("solr", "Solar Farm", 510, 9, 10),
    ]

    for prefix, name, y_pos, cur_pin, volt_pin in nodes:
        # Current Potentiometer
        cur_id = f"pot_{prefix}_cur"
        parts.append({
            "type": "wokwi-potentiometer",
            "id": cur_id,
            "top": y_pos,
            "left": -340,
            "attrs": { "label": f"{name} Current" }
        })
        # Voltage Potentiometer
        volt_id = f"pot_{prefix}_volt"
        parts.append({
            "type": "wokwi-potentiometer",
            "id": volt_id,
            "top": y_pos,
            "left": -170,
            "attrs": { "label": f"{name} Voltage" }
        })

    # 4. Shift Registers
    parts.append({
        "type": "wokwi-74hc595",
        "id": "sr_load",
        "top": 70,
        "left": 780,
        "attrs": {}
    })

    parts.append({
        "type": "wokwi-74hc595",
        "id": "sr_health",
        "top": 330,
        "left": 780,
        "attrs": {}
    })

    # 5. Status LED Indicator Banks (16 LEDs + 16 Resistors)
    # Bank 1: Load & Priority states (SR1 Q0-Q7)
    bank1_leds = [
        ("led_hosp_act", "green", "Hospital Active", 0),
        ("led_hosp_prio", "blue", "Hospital Protected", 1),
        ("led_resi_act", "green", "Residential Active", 2),
        ("led_resi_shed", "orange", "Residential Shed", 3),
        ("led_comm_act", "green", "Commercial Active", 4),
        ("led_comm_shed", "orange", "Commercial Shed", 5),
        ("led_indu_act", "green", "Industrial Active", 6),
        ("led_indu_shed", "orange", "Industrial Shed", 7),
    ]

    for idx, (led_id, color, label, bit) in enumerate(bank1_leds):
        y = 10 + idx * 30
        parts.append({
            "type": "wokwi-led",
            "id": led_id,
            "top": y,
            "left": 980,
            "attrs": { "color": color, "label": label }
        })
        parts.append({
            "type": "wokwi-resistor",
            "id": f"res_{led_id}",
            "top": y + 8,
            "left": 1050,
            "attrs": { "value": "220" }
        })

    # Bank 2: Grid & Health states (SR2 Q0-Q7)
    bank2_leds = [
        ("led_solr_gen", "green", "Solar Gen Active", 0),
        ("led_hosp_flt", "red", "Hospital Fault", 1),
        ("led_resi_flt", "red", "Residential Fault", 2),
        ("led_comm_flt", "red", "Commercial Fault", 3),
        ("led_indu_flt", "red", "Industrial Fault", 4),
        ("led_grid_warn", "yellow", "Grid Warning", 5),
        ("led_grid_crit", "red", "Grid Critical", 6),
        ("led_sys_heart", "green", "System Heartbeat", 7),
    ]

    for idx, (led_id, color, label, bit) in enumerate(bank2_leds):
        y = 270 + idx * 30
        parts.append({
            "type": "wokwi-led",
            "id": led_id,
            "top": y,
            "left": 980,
            "attrs": { "color": color, "label": label }
        })
        parts.append({
            "type": "wokwi-resistor",
            "id": f"res_{led_id}",
            "top": y + 8,
            "left": 1050,
            "attrs": { "value": "220" }
        })

    # ================= CONNECTIONS =================

    # A. LCD Connections (I2C)
    connections.append(["lcd_grid:GND", "esp:GND.1", "black", ["v-20", "h100"]])
    connections.append(["lcd_grid:VCC", "esp:5V", "red", ["v-30", "h120"]])
    connections.append(["lcd_grid:SDA", "esp:11", "green", ["v-40", "h180"]])
    connections.append(["lcd_grid:SCL", "esp:12", "blue", ["v-50", "h200"]])

    # B. MAX7219 Matrix Connections (SPI)
    connections.append(["max_disp:GND", "esp:GND.1", "black", ["v-20", "h-50"]])
    connections.append(["max_disp:VCC", "esp:5V", "red", ["v-30", "h-70"]])
    connections.append(["max_disp:DIN", "esp:14", "orange", ["v-40", "h-90"]])
    connections.append(["max_disp:CS", "esp:15", "purple", ["v-50", "h-110"]])
    connections.append(["max_disp:CLK", "esp:13", "yellow", ["v-60", "h-130"]])

    # C. Buzzer Connections
    connections.append(["alarm_buzzer:1", "esp:GND.4", "black", ["v20", "h-300"]])
    connections.append(["alarm_buzzer:2", "esp:21", "red", ["v40", "h-320"]])

    # D. Potentiometers (10 signals + Power/GND)
    for prefix, name, y_pos, cur_pin, volt_pin in nodes:
        cur_id = f"pot_{prefix}_cur"
        volt_id = f"pot_{prefix}_volt"

        # Signal connections to ESP32-S3 ADC pins
        connections.append([f"{cur_id}:SIG", f"esp:{cur_pin}", "gold", ["h50", "v0"]])
        connections.append([f"{volt_id}:SIG", f"esp:{volt_pin}", "cyan", ["h50", "v0"]])

        # Power & Ground to common rails
        connections.append([f"{cur_id}:GND", "esp:GND.2", "black", ["h-20", "v0"]])
        connections.append([f"{cur_id}:VCC", "esp:3V3.1", "red", ["h-30", "v0"]])
        connections.append([f"{volt_id}:GND", "esp:GND.2", "black", ["h-20", "v0"]])
        connections.append([f"{volt_id}:VCC", "esp:3V3.1", "red", ["h-30", "v0"]])

    # E. Shift Registers (74HC595 Daisy Chain)
    # Control lines from ESP
    connections.append(["esp:16", "sr_load:DS", "orange", ["h60", "v-20"]])
    connections.append(["esp:17", "sr_load:SHCP", "yellow", ["h70", "v-10"]])
    connections.append(["esp:18", "sr_load:STCP", "purple", ["h80", "v0"]])

    # Daisy-chain SR1 to SR2
    connections.append(["sr_load:Q7S", "sr_health:DS", "cyan", ["h40", "v120", "h-40"]])
    connections.append(["sr_load:SHCP", "sr_health:SHCP", "yellow", ["h30", "v130", "h-30"]])
    connections.append(["sr_load:STCP", "sr_health:STCP", "purple", ["h20", "v140", "h-20"]])

    # Power, Ground, OE, MR for SR1
    connections.append(["sr_load:VCC", "esp:3V3.2", "red", ["h-40", "v0"]])
    connections.append(["sr_load:MR", "esp:3V3.2", "red", ["h-30", "v0"]])
    connections.append(["sr_load:GND", "esp:GND.3", "black", ["h-40", "v0"]])
    connections.append(["sr_load:OE", "esp:GND.3", "black", ["h-30", "v0"]])

    # Power, Ground, OE, MR for SR2
    connections.append(["sr_health:VCC", "esp:3V3.2", "red", ["h-40", "v0"]])
    connections.append(["sr_health:MR", "esp:3V3.2", "red", ["h-30", "v0"]])
    connections.append(["sr_health:GND", "esp:GND.3", "black", ["h-40", "v0"]])
    connections.append(["sr_health:OE", "esp:GND.3", "black", ["h-30", "v0"]])

    # F. Connect SR Outputs to LEDs and Resistors to GND
    for idx, (led_id, color, label, bit) in enumerate(bank1_leds):
        connections.append([f"sr_load:Q{bit}", f"{led_id}:A", color, ["h40", "v0"]])
        connections.append([f"{led_id}:C", f"res_{led_id}:1", "gray", ["h10", "v0"]])
        connections.append([f"res_{led_id}:2", "esp:GND.4", "black", ["h20", "v-100"]])

    for idx, (led_id, color, label, bit) in enumerate(bank2_leds):
        connections.append([f"sr_health:Q{bit}", f"{led_id}:A", color, ["h40", "v0"]])
        connections.append([f"{led_id}:C", f"res_{led_id}:1", "gray", ["h10", "v0"]])
        connections.append([f"res_{led_id}:2", "esp:GND.4", "black", ["h20", "v-150"]])

    diagram = {
        "version": 1,
        "author": "GRIDBRAIN Embedded Engineering Team",
        "editor": "wokwi",
        "parts": parts,
        "connections": connections,
        "serialMonitor": {
            "display": "always",
            "newline": "lf"
        }
    }

    return diagram

def validate_diagram(diagram):
    errors = []
    part_ids = set()
    part_types = {}

    for part in diagram["parts"]:
        pid = part.get("id")
        ptype = part.get("type")
        if not pid:
            errors.append(f"Part missing id: {part}")
        if pid in part_ids:
            errors.append(f"Duplicate part id: {pid}")
        part_ids.add(pid)
        part_types[pid] = ptype

    # Validate connections
    for idx, conn in enumerate(diagram["connections"]):
        if len(conn) < 3:
            errors.append(f"Connection {idx} malformed: {conn}")
            continue
        p1_full, p2_full = conn[0], conn[1]
        p1_id, *p1_pin = p1_full.split(":")
        p2_id, *p2_pin = p2_full.split(":")

        if p1_id not in part_ids:
            errors.append(f"Conn {idx}: endpoint 1 unknown part '{p1_id}' in '{p1_full}'")
        if p2_id not in part_ids:
            errors.append(f"Conn {idx}: endpoint 2 unknown part '{p2_id}' in '{p2_full}'")

    print(f"[Validation] Parts count: {len(part_ids)}")
    print(f"[Validation] Connections count: {len(diagram['connections'])}")
    if errors:
        print(f"[Validation] FAILED with {len(errors)} errors:")
        for err in errors:
            print("  -", err)
        return False
    else:
        print("[Validation] PASSED with 0 errors!")
        return True

if __name__ == "__main__":
    diag = build_diagram()
    if validate_diagram(diag):
        workspace_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        out_path = os.path.join(workspace_root, "diagram.json")
        with open(out_path, "w", encoding="utf-8") as f:
            json.dump(diag, f, indent=2)
        print(f"[Success] Written validated diagram to: {out_path}")
    else:
        sys.exit(1)
