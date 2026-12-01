# GridBrain — Resilient Smart-Grid Energy Management

GridBrain is a smart-grid monitoring and advisory platform that models a distributed microgrid, visualizes node-level electrical telemetry, and demonstrates priority-based load management across hardware, simulation, and predefined demo modes.

## Overview

GridBrain brings together a web dashboard, a FastAPI backend, and an ESP32-S3/Wokwi microgrid simulator. It is designed to explore how a distributed energy system can monitor generation and demand, identify node faults, protect critical loads, and shed flexible loads when available generation is insufficient.

The application provides three operating modes:

- **Hardware Mode** — Dashboard view for three hardware edge nodes: an ESP32-S3 coordinator, an ESP8266 hospital/critical-load node, and an Arduino Uno residential node with an ACS712 current sensor.
- **Simulation Mode** — Five logical Wokwi nodes: a solar generation source, a protected critical load, and three flexible demand nodes. The dashboard includes ten adjustable current/voltage inputs and simulated fault controls.
- **Demo Mode** — Predefined scenarios for **Normal Operation**, **Power Surge**, and **Faulty Node Isolation**, with trend and advisory views.

> **Simulation and safety notice:** The included Wokwi circuit is a software simulation. Its electrical measurements are generated from potentiometer inputs; it does not connect to, switch, or model physical AC mains electricity. Do not treat simulated readings or control logic as certified protection equipment.

## Key Features

- **Multi-mode monitoring:** Switch between hardware, five-node simulation, and predefined demo scenarios.
- **Node-level telemetry:** Inspect current, voltage, power, health, anomaly score, connectivity/isolation state, recovery state, and recommended actions.
- **Grid balance view:** Compare available generation with requested and effective demand, and display surplus or deficit.
- **Priority-based load management:** Protect the critical hospital load while shedding flexible loads in a defined order when generation is inadequate.
- **Fault injection and recovery:** Inject or clear simulated node faults to explore isolation and recovery behavior.
- **Interactive Wokwi inputs:** Adjust current and voltage values for the five simulated nodes using ten potentiometer controls.
- **Telemetry trends and event log:** Review current/power trends and system events through the dashboard.
- **Embedded simulator displays:** The ESP32-S3 simulation uses a 20×4 I2C LCD, a MAX7219 4-in-1 dot-matrix display, a 16-LED status bank, and a piezo buzzer.
- **JSON serial telemetry:** Firmware emits structured node telemetry and system summaries over serial at 115200 baud.
- **Serial command interface:** Supports status queries, fault injection/recovery, scenario selection, and reset commands.

## System Architecture

```text
                 ┌──────────────────────────────┐
                 │       React Dashboard        │
                 │  Vite · TypeScript · Charts  │
                 └──────────────┬───────────────┘
                                │ HTTP / JSON
                 ┌──────────────▼───────────────┐
                 │       FastAPI Backend        │
                 │ State · Modes · Scenarios    │
                 │ Simulation · Hardware API   │
                 └──────────────┬───────────────┘
                                │
                 ┌──────────────▼───────────────┐
                 │    ESP32-S3 Wokwi Firmware   │
                 │ ADC Inputs · Grid Logic      │
                 │ LCD · Matrix · LEDs · Buzzer │
                 └──────────────────────────────┘
```

The backend exposes REST endpoints for dashboard state, operating-mode changes, demo scenarios, Wokwi potentiometer updates, simulator commands, hardware telemetry, and system reset.

## Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React 19, TypeScript, Vite |
| Charts and icons | Recharts, Lucide React |
| Backend | Python, FastAPI, Pydantic, Uvicorn |
| Embedded firmware | Arduino framework, ESP32-S3 |
| Hardware simulation | Wokwi, PlatformIO |
| Firmware libraries | LiquidCrystal_I2C, MD_MAX72XX, ArduinoJson |

## Repository Structure

```text
Gridbrain/
├── backend/
│   ├── main.py
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── App.tsx
│   │   ├── App.css
│   │   ├── index.css
│   │   └── main.tsx
│   ├── package.json
│   └── vite.config.ts
└── simulator/
    ├── wokwi_bridge.py
    └── GRIDBRAIN-Wokwi-Simulator/
        ├── src/main.cpp
        ├── diagram.json
        ├── platformio.ini
        ├── wokwi.toml
        └── README.md
```

## Getting Started

### Prerequisites

- Python 3.10 or later
- Node.js and npm
- Git
- PlatformIO (only if building the embedded simulator firmware)
- Visual Studio Code with the Wokwi extension (for running the circuit simulation)

### 1. Clone the Repository

```bash
git clone https://github.com/bargav3005/Gridbrain.git
cd Gridbrain
```

### 2. Start the Backend

```bash
cd backend
python -m venv .venv
```

Activate the virtual environment:

**Windows PowerShell**

```powershell
.venv\Scripts\Activate.ps1
```

**macOS / Linux**

```bash
source .venv/bin/activate
```

Install dependencies and run the API:

```bash
pip install -r requirements.txt
uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

The backend health endpoint is available at:

`http://127.0.0.1:8000/api/health`

FastAPI's interactive API documentation is available at:

`http://127.0.0.1:8000/docs`

### 3. Start the Frontend

Open a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Vite prints the local development URL (typically `http://localhost:5173`). Open that URL in your browser.

> The frontend uses relative `/api/...` requests. For local development, configure the Vite development server to proxy `/api` to `http://127.0.0.1:8000` if a proxy is not already configured. Review `vite.config.ts` when setting up a new environment.

### 4. Run the Wokwi Firmware Simulation (Optional)

```bash
cd simulator/GRIDBRAIN-Wokwi-Simulator
pio run
```

Open the simulator folder in VS Code, open `diagram.json`, and start the simulation using the **Wokwi: Start Simulator** command.

The simulator is configured for an **ESP32-S3 DevKitC-1** and uses a serial monitor speed of **115200 baud**.

## Grid Model and Control Policy

The Wokwi firmware models five logical nodes:

1. **Hospital** — Critical load; protected from automatic load shedding.
2. **Residential Area** — Flexible load; first candidate for shedding.
3. **Commercial Area** — Noncritical load; second candidate for shedding.
4. **Industrial Area** — High-demand load; third candidate for shedding.
5. **Solar Farm** — Simulated generation source.

For each node, requested power is calculated as:

```text
Power (W) = Current (A) × Voltage (V)
```

The simulator compares solar generation with total requested demand. When generation is insufficient, flexible loads are shed in the order:

**Residential → Commercial → Industrial**

The hospital remains protected by the firmware policy.

Shed loads are restored in reverse order when sufficient reserve is available. The firmware README documents a 150 W restoration margin and a 2500 ms minimum dwell time to reduce rapid switching.

## Wokwi Simulator Details

The ESP32-S3 firmware uses:

- Ten analog potentiometer inputs for current and voltage measurements across five logical nodes.
- A 20×4 I2C LCD for grid balance, load states, and health pages.
- A MAX7219 4-in-1 dot-matrix display for rotating node telemetry.
- Two daisy-chained 74HC595 shift registers driving 16 status LEDs.
- A piezo buzzer for critical-deficit and node-fault alerts.
- JSON telemetry records for individual nodes and overall system summaries.

The simulator's `README.md` contains the detailed GPIO allocation, input ranges, LED mapping, telemetry schema, and simulation verification checklist.

### Serial Commands

Commands are entered through the Wokwi Serial Monitor:

| Command | Purpose |
|---|---|
| `HELP` | List supported commands |
| `STATUS` | Display the current grid summary |
| `FAULT <node>` | Inject a fault into a node |
| `RECOVER <node>` | Clear a node fault |
| `SCENARIO NORMAL` | Restore the normal scenario |
| `SCENARIO SURGE` | Activate the surge scenario |
| `RESET` | Reset simulator state |

Use node identifiers supported by the firmware (for example, `hospital`, `residential`, `commercial`, `industrial`, and `solar_farm`).

## Backend API

The FastAPI service provides these main routes:

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/health` | Backend health check |
| `GET` | `/api/state` | Retrieve current application/grid state |
| `POST` | `/api/mode` | Change operating mode (`hardware`, `simulation`, `demo`) |
| `POST` | `/api/demo/scenario` | Select a demo scenario (`normal`, `surge`, `isolation`) |
| `POST` | `/api/simulation/wokwi-pots` | Update Wokwi potentiometer values |
| `POST` | `/api/simulation/wokwi-command` | Send a simulator command |
| `POST` | `/api/hardware/telemetry` | Submit hardware-node telemetry |
| `POST` | `/api/reset` | Reset application state |

See `http://127.0.0.1:8000/docs` while the backend is running for request schemas and interactive API exploration.

## Development

Frontend scripts (run from `frontend/`):

```bash
npm run dev       # Start Vite development server
npm run build     # Type-check and build the frontend
npm run lint      # Run ESLint
npm run preview   # Preview the production build
```

Firmware build (run from the simulator project directory):

```bash
pio run
```

## Scope and Limitations

- Hardware Mode provides a dashboard/API model for three hardware nodes; physical connectivity and deployment depend on the external hardware setup.
- Simulation Mode and the Wokwi circuit use simulated electrical values, not real grid measurements.
- Demo scenarios are predefined demonstrations, not predictive guarantees.
- The project is a prototype for experimentation and research, not a certified grid controller, protection relay, or safety system.
- The repository does not document a production deployment configuration or a live external AI-service integration; do not assume these are included.

## License

No license file was identified in the supplied repository. Add a `LICENSE` file before distributing or reusing the project under an open-source license.
