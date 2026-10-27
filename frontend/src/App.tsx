import { useEffect, useMemo, useState } from 'react'
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  ChevronRight,
  CircleAlert,
  Clock3,
  Cpu,
  Factory,
  Flame,
  Gauge,
  HeartPulse,
  House,
  Layers,
  Play,
  Radio,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sparkles,
  Square,
  Sun,
  Terminal,
  TrendingUp,
  Zap,
} from 'lucide-react'
import {
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import './App.css'

export type Mode = 'hardware' | 'simulation' | 'demo'
export type DemoScenario = 'normal' | 'surge' | 'isolation'

interface HistoryPoint {
  time: string
  current: number
  power: number
  voltage: number
}

interface ElectricalParams {
  current: number
  currentUnit: string
  voltage: number
  voltageUnit: string
  power: number
  powerUnit: string
  loadState: string
}

interface FaultAndHealthParams {
  anomalyScore: number
  isolationState: string
  recoveryState: string
}

interface LocalDecisionParams {
  requiredLoad: number
  requiredLoadUnit: string
  assignedPriority: string
  recommendedAction: string
}

interface GridNode {
  id: string
  name: string
  shortName: string
  mcu: string
  role: string
  description: string
  healthPercent: number
  status: 'online' | 'stale' | 'isolated' | string
  lastSeen: string
  electrical: ElectricalParams
  faultAndHealth: FaultAndHealthParams
  localDecision: LocalDecisionParams
  specificVisuals: Record<string, any>
  aiAnalysis: string
  history: HistoryPoint[]
}

interface WokwiPotsState {
  pot_node1_cur: number
  pot_node1_volt: number
  pot_node2_cur: number
  pot_node2_volt: number
  pot_node3_cur: number
  pot_node3_volt: number
  pot_node4_cur: number
  pot_node4_volt: number
  pot_node5_cur: number
  pot_node5_volt: number
}

interface WokwiState {
  pots: WokwiPotsState
  faults: Record<string, boolean>
  load_states: Record<string, string>
  grid_condition: string
}

interface DemoAnalysis {
  title: string
  subtitle: string
  description: string
  changesInTrends: {
    balance: string
    voltageTrend: string
    currentTrend: string
    curtailment: string
    protection: string
  }
  advisory: string
}

interface GridStateResponse {
  timestamp: string
  mode: Mode
  demoScenario: DemoScenario
  demoAnalysis?: DemoAnalysis
  balance: number
  totalSupply: number
  totalDemand: number
  pieData: Array<{ nodeId: string; name: string; value: number; color: string }>
  nodes: GridNode[]
  events: Array<{
    id: number
    timestamp: string
    severity: 'info' | 'warning' | 'critical'
    category: string
    nodeId: string | null
    message: string
  }>
  wokwiPots?: WokwiState
}

const INITIAL_SIMULATION_NODES: GridNode[] = [
  {
    id: 'sim-1',
    name: 'Node 1 — Generation Source',
    shortName: 'Node 1 (Solar Bus)',
    mcu: 'Wokwi ESP32 Node 1 (Solar Inverter)',
    role: 'Generation Source',
    description: 'Main solar generation feed supplying the local DC/AC microgrid bus.',
    healthPercent: 100,
    status: 'online',
    lastSeen: 'Live Wokwi Stream',
    electrical: {
      current: 18.0,
      currentUnit: 'A',
      voltage: 240.0,
      voltageUnit: 'V',
      power: 4.32,
      powerUnit: 'kW',
      loadState: 'GENERATING (Bus Supply)',
    },
    faultAndHealth: {
      anomalyScore: 0.02,
      isolationState: 'Connected',
      recoveryState: 'Stable',
    },
    localDecision: {
      requiredLoad: 4.32,
      requiredLoadUnit: 'kW',
      assignedPriority: 'Primary Supply',
      recommendedAction: 'Maintain active solar MPPT generation and reserve dispatch headroom.',
    },
    specificVisuals: {
      availableSupply: '4.32 kW',
      totalRequestedDemand: '3.50 kW',
      estimatedDeficit: '0.00 kW',
      nodeConnectivity: 'Mesh Primary (Wokwi)',
      priorityDecisions: 'Supply Primary · Feeds all sub-buses',
      controllerStatus: 'Optimal Inverter Tracking',
    },
    aiAnalysis: 'Solar generation unit operating at peak 4.32 kW across 240V bus with minimal harmonic distortion.',
    history: [
      { time: '10:00:00', current: 17.8, power: 4.28, voltage: 240.2 },
      { time: '10:00:02', current: 18.0, power: 4.32, voltage: 240.0 },
      { time: '10:00:04', current: 18.1, power: 4.34, voltage: 239.9 },
      { time: '10:00:06', current: 17.9, power: 4.30, voltage: 240.1 },
      { time: '10:00:08', current: 18.0, power: 4.32, voltage: 240.0 },
    ],
  },
  {
    id: 'sim-2',
    name: 'Node 2 — Critical Load (Protected)',
    shortName: 'Node 2 (Critical)',
    mcu: 'Wokwi Node 2 Controller',
    role: 'Critical Protected Load',
    description: 'Critical facility requiring guaranteed uninterrupted power with zero shedding.',
    healthPercent: 99,
    status: 'online',
    lastSeen: 'Live Wokwi Stream',
    electrical: {
      current: 4.2,
      currentUnit: 'A',
      voltage: 230.0,
      voltageUnit: 'V',
      power: 0.97,
      powerUnit: 'kW',
      loadState: 'CONNECTED (Protected)',
    },
    faultAndHealth: {
      anomalyScore: 0.01,
      isolationState: 'Connected',
      recoveryState: 'Ready',
    },
    localDecision: {
      requiredLoad: 0.97,
      requiredLoadUnit: 'kW',
      assignedPriority: 'Priority 1 (Protected)',
      recommendedAction: 'Continuous protection enabled. Fallback local battery reserve engaged if bus drops.',
    },
    specificVisuals: {
      essentialLoadStatus: 'Energized (100%)',
      flexibleLoadStatus: 'Locked Non-sheddable',
      nodeHealth: '99% Normal',
      lastTelemetryTime: 'Wokwi Live (0s ago)',
      unmetCriticalDemand: '0.00 kW',
    },
    aiAnalysis: 'Priority 1 critical feeder operating steadily at 0.97 kW with protected status.',
    history: [
      { time: '10:00:00', current: 4.1, power: 0.95, voltage: 230.0 },
      { time: '10:00:02', current: 4.2, power: 0.97, voltage: 230.0 },
      { time: '10:00:04', current: 4.2, power: 0.97, voltage: 230.0 },
      { time: '10:00:06', current: 4.3, power: 0.99, voltage: 229.8 },
      { time: '10:00:08', current: 4.2, power: 0.97, voltage: 230.0 },
    ],
  },
  {
    id: 'sim-3',
    name: 'Node 3 — Flexible Load 1',
    shortName: 'Node 3 (Flex 1)',
    mcu: 'Wokwi Node 3 Controller',
    role: 'Flexible Load (Priority 4)',
    description: 'First stage sheddable municipal load with configurable priority curtailment.',
    healthPercent: 98,
    status: 'online',
    lastSeen: 'Live Wokwi Stream',
    electrical: {
      current: 6.0,
      currentUnit: 'A',
      voltage: 230.0,
      voltageUnit: 'V',
      power: 1.38,
      powerUnit: 'kW',
      loadState: 'CONNECTED',
    },
    faultAndHealth: {
      anomalyScore: 0.03,
      isolationState: 'Connected',
      recoveryState: 'Normal',
    },
    localDecision: {
      requiredLoad: 1.38,
      requiredLoadUnit: 'kW',
      assignedPriority: 'Priority 4 (First to shed)',
      recommendedAction: 'Operate normally. Mark as first candidate for curtailment during supply deficit.',
    },
    specificVisuals: {
      branchCurrent: '6.00 A',
      estimatedBranchPower: '1.38 kW',
      flexibleLoadState: 'Energized',
      configuredDemand: '1.38 kW',
      nodeHealth: '98% Nominal',
    },
    aiAnalysis: 'Flexible branch drawing 6.0A at nominal 230V without branch overload.',
    history: [
      { time: '10:00:00', current: 5.9, power: 1.36, voltage: 230.0 },
      { time: '10:00:02', current: 6.0, power: 1.38, voltage: 230.0 },
      { time: '10:00:04', current: 6.1, power: 1.40, voltage: 229.9 },
      { time: '10:00:06', current: 6.0, power: 1.38, voltage: 230.0 },
      { time: '10:00:08', current: 6.0, power: 1.38, voltage: 230.0 },
    ],
  },
  {
    id: 'sim-4',
    name: 'Node 4 — Flexible Load 2',
    shortName: 'Node 4 (Flex 2)',
    mcu: 'Wokwi Node 4 Controller',
    role: 'Flexible Load (Priority 3)',
    description: 'Second stage sheddable commercial load.',
    healthPercent: 99,
    status: 'online',
    lastSeen: 'Live Wokwi Stream',
    electrical: {
      current: 5.2,
      currentUnit: 'A',
      voltage: 230.0,
      voltageUnit: 'V',
      power: 1.20,
      powerUnit: 'kW',
      loadState: 'CONNECTED',
    },
    faultAndHealth: {
      anomalyScore: 0.02,
      isolationState: 'Connected',
      recoveryState: 'Normal',
    },
    localDecision: {
      requiredLoad: 1.20,
      requiredLoadUnit: 'kW',
      assignedPriority: 'Priority 3 (Second to shed)',
      recommendedAction: 'Maintain energization. Curtail after Node 3 if deficit exceeds 1.5 kW.',
    },
    specificVisuals: {
      branchCurrent: '5.20 A',
      estimatedBranchPower: '1.20 kW',
      flexibleLoadState: 'Energized',
      configuredDemand: '1.20 kW',
      nodeHealth: '99% Nominal',
    },
    aiAnalysis: 'Commercial feeder running stably at 1.2 kW. Normal thermal profile.',
    history: [
      { time: '10:00:00', current: 5.1, power: 1.18, voltage: 230.0 },
      { time: '10:00:02', current: 5.2, power: 1.20, voltage: 230.0 },
      { time: '10:00:04', current: 5.2, power: 1.20, voltage: 230.0 },
      { time: '10:00:06', current: 5.3, power: 1.22, voltage: 229.9 },
      { time: '10:00:08', current: 5.2, power: 1.20, voltage: 230.0 },
    ],
  },
  {
    id: 'sim-5',
    name: 'Node 5 — High-Demand Load',
    shortName: 'Node 5 (Demand)',
    mcu: 'Wokwi Node 5 Controller',
    role: 'High-Demand Heavy Load',
    description: 'High consumption load branch with active monitoring.',
    healthPercent: 96,
    status: 'online',
    lastSeen: 'Live Wokwi Stream',
    electrical: {
      current: 8.5,
      currentUnit: 'A',
      voltage: 230.0,
      voltageUnit: 'V',
      power: 1.96,
      powerUnit: 'kW',
      loadState: 'CONNECTED',
    },
    faultAndHealth: {
      anomalyScore: 0.04,
      isolationState: 'Connected',
      recoveryState: 'Normal',
    },
    localDecision: {
      requiredLoad: 1.96,
      requiredLoadUnit: 'kW',
      assignedPriority: 'Priority 2 (Third to shed)',
      recommendedAction: 'Monitor high draw for sudden line transients or excessive heating.',
    },
    specificVisuals: {
      branchCurrent: '8.50 A',
      estimatedBranchPower: '1.96 kW',
      flexibleLoadState: 'Energized',
      configuredDemand: '1.96 kW',
      nodeHealth: '96% Nominal',
    },
    aiAnalysis: 'Node 5 drawing 1.96 kW. Operating within safety threshold of feeder line.',
    history: [
      { time: '10:00:00', current: 8.4, power: 1.93, voltage: 230.0 },
      { time: '10:00:02', current: 8.5, power: 1.96, voltage: 230.0 },
      { time: '10:00:04', current: 8.6, power: 1.98, voltage: 229.8 },
      { time: '10:00:06', current: 8.5, power: 1.96, voltage: 230.0 },
      { time: '10:00:08', current: 8.5, power: 1.96, voltage: 230.0 },
    ],
  },
]

const INITIAL_PIE_DATA = [
  { nodeId: 'sim-1', name: 'Node 1 (Solar Bus)', value: 4.32, color: '#f59e0b' },
  { nodeId: 'sim-2', name: 'Node 2 (Critical)', value: 0.97, color: '#10b981' },
  { nodeId: 'sim-3', name: 'Node 3 (Flex 1)', value: 1.38, color: '#38bdf8' },
  { nodeId: 'sim-4', name: 'Node 4 (Flex 2)', value: 1.2, color: '#818cf8' },
  { nodeId: 'sim-5', name: 'Node 5 (Demand)', value: 1.96, color: '#c084fc' },
]

export default function App() {
  const [mode, setMode] = useState<Mode>('simulation')
  const [selectedNodeId, setSelectedNodeId] = useState<string>('sim-1')
  const [demoScenario, setDemoScenario] = useState<DemoScenario>('normal')
  const [demoAnalysis, setDemoAnalysis] = useState<DemoAnalysis>({
    title: 'Normal Operation',
    subtitle: 'No power surges or demand surge',
    description:
      'Baseline microgrid operation in equilibrium. Generation capacity comfortably satisfies all active loads with zero power surges or unexpected demand peaks. Bus voltage is balanced at 230 V.',
    changesInTrends: {
      balance: 'Stable surplus of +38.5 kW across the grid bus.',
      voltageTrend: 'Steady baseline at 230.0 V (± 0.5 V ripple).',
      currentTrend: 'Continuous, harmonic-free currents across all branches.',
      curtailment: 'Zero load shedding. 100% of municipal and critical feeders energized.',
      protection: 'Relays remain in closed nominal state. Anomaly scores under 3%.',
    },
    advisory: 'Nominal equilibrium sustained. Maintain standard generation setpoints and reserve margins.',
  })
  const [nodes, setNodes] = useState<GridNode[]>(INITIAL_SIMULATION_NODES)
  const [balance, setBalance] = useState<number>(0.82)
  const [totalSupply, setTotalSupply] = useState<number>(4.32)
  const [totalDemand, setTotalDemand] = useState<number>(3.5)
  const [pieData, setPieData] = useState<Array<{ nodeId: string; name: string; value: number; color: string }>>(INITIAL_PIE_DATA)
  const [events, setEvents] = useState<any[]>([])
  const [isSimRunning, setIsSimRunning] = useState<boolean>(true)
  const [isBackendConnected, setIsBackendConnected] = useState<boolean>(false)
  const [showWokwiConsole, setShowWokwiConsole] = useState<boolean>(true)

  const [wokwiState, setWokwiState] = useState<WokwiState>({
    pots: {
      pot_node1_cur: 18.0,
      pot_node1_volt: 240.0,
      pot_node2_cur: 4.2,
      pot_node2_volt: 230.0,
      pot_node3_cur: 6.0,
      pot_node3_volt: 230.0,
      pot_node4_cur: 5.2,
      pot_node4_volt: 230.0,
      pot_node5_cur: 8.5,
      pot_node5_volt: 230.0,
    },
    faults: { 'node-1': false, 'node-2': false, 'node-3': false, 'node-4': false, 'node-5': false },
    load_states: { 'node-1': 'ON', 'node-2': 'ON', 'node-3': 'ON', 'node-4': 'ON', 'node-5': 'ON' },
    grid_condition: 'NORMAL',
  })

  // Fetch state from backend
  const fetchState = async () => {
    try {
      const res = await fetch('/api/state')
      if (res.ok) {
        const data: GridStateResponse = await res.json()
        setNodes(data.nodes)
        setMode(data.mode)
        setDemoScenario(data.demoScenario)
        if (data.demoAnalysis) setDemoAnalysis(data.demoAnalysis)
        setBalance(data.balance)
        setTotalSupply(data.totalSupply)
        setTotalDemand(data.totalDemand)
        setPieData(data.pieData)
        setEvents(data.events)
        if (data.wokwiPots) setWokwiState(data.wokwiPots)
        setIsBackendConnected(true)

        // Ensure selected node exists in the current mode's node list
        if (!data.nodes.some((n) => n.id === selectedNodeId)) {
          if (data.nodes.length > 0) {
            setSelectedNodeId(data.nodes[0].id)
          }
        }
      }
    } catch {
      setIsBackendConnected(false)
    }
  }

  useEffect(() => {
    fetchState()
    const interval = window.setInterval(() => {
      if (isSimRunning) fetchState()
    }, 1500)
    return () => clearInterval(interval)
  }, [isSimRunning, selectedNodeId])

  // Change Mode API handler
  const handleModeChange = async (newMode: Mode) => {
    setMode(newMode)
    try {
      const res = await fetch('/api/mode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: newMode }),
      })
      if (res.ok) {
        const data = await res.json()
        setNodes(data.nodes)
        setBalance(data.balance)
        setTotalSupply(data.totalSupply)
        setTotalDemand(data.totalDemand)
        setPieData(data.pieData)
        if (data.demoAnalysis) setDemoAnalysis(data.demoAnalysis)
        if (data.nodes.length > 0) {
          setSelectedNodeId(data.nodes[0].id)
        }
      }
    } catch (e) {
      console.warn('Mode change error', e)
    }
  }

  // Change Demo Scenario API handler
  const handleScenarioChange = async (scenario: DemoScenario) => {
    setDemoScenario(scenario)
    try {
      const res = await fetch('/api/demo/scenario', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scenario }),
      })
      if (res.ok) {
        const data = await res.json()
        setNodes(data.nodes)
        setBalance(data.balance)
        setTotalSupply(data.totalSupply)
        setTotalDemand(data.totalDemand)
        setPieData(data.pieData)
        if (data.demoAnalysis) setDemoAnalysis(data.demoAnalysis)
      }
    } catch (e) {
      console.warn('Scenario change error', e)
    }
  }

  // Wokwi Potentiometer update
  const updateWokwiPot = async (partial: Partial<WokwiPotsState>) => {
    setWokwiState((prev) => ({
      ...prev,
      pots: { ...prev.pots, ...partial },
    }))

    try {
      const res = await fetch('/api/simulation/wokwi-pots', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(partial),
      })
      if (res.ok) {
        const data = await res.json()
        setNodes(data.nodes)
        setBalance(data.balance)
        setTotalSupply(data.totalSupply)
        setTotalDemand(data.totalDemand)
        setPieData(data.pieData)
        if (data.wokwiPots) setWokwiState(data.wokwiPots)
      }
    } catch (e) {
      console.warn('Pot update error', e)
    }
  }

  // Wokwi Command
  const sendWokwiCommand = async (command: string) => {
    try {
      const res = await fetch('/api/simulation/wokwi-command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command }),
      })
      if (res.ok) {
        const data = await res.json()
        if (data.state) {
          setNodes(data.state.nodes)
          setBalance(data.state.balance)
          setTotalSupply(data.state.totalSupply)
          setTotalDemand(data.state.totalDemand)
          setPieData(data.state.pieData)
          if (data.state.wokwiPots) setWokwiState(data.state.wokwiPots)
        }
      }
    } catch (e) {
      console.warn('Command error', e)
    }
  }

  const handleReset = async () => {
    try {
      await fetch('/api/reset', { method: 'POST' })
      fetchState()
    } catch (e) {
      console.warn('Reset error', e)
    }
  }

  // Active selected node
  const activeNode = useMemo(() => {
    return nodes.find((n) => n.id === selectedNodeId) || nodes[0] || null
  }, [nodes, selectedNodeId])

  const getNodeIcon = (id: string) => {
    if (id === 'sim-1' || id === 'hw-1') return Sun
    if (id === 'sim-2' || id === 'hw-2') return HeartPulse
    if (id === 'sim-3' || id === 'hw-3') return House
    if (id === 'sim-4') return Zap
    if (id === 'sim-5') return Factory
    return Cpu
  }

  // Calculate live Wokwi values for display
  const genW = Math.round(wokwiState.pots.pot_node1_cur * wokwiState.pots.pot_node1_volt)
  const reqN2 = Math.round(wokwiState.pots.pot_node2_cur * wokwiState.pots.pot_node2_volt)
  const reqN3 = Math.round(wokwiState.pots.pot_node3_cur * wokwiState.pots.pot_node3_volt)
  const reqN4 = Math.round(wokwiState.pots.pot_node4_cur * wokwiState.pots.pot_node4_volt)
  const reqN5 = Math.round(wokwiState.pots.pot_node5_cur * wokwiState.pots.pot_node5_volt)
  const totalReqW = reqN2 + reqN3 + reqN4 + reqN5

  return (
    <main className="app-shell">
      {/* ---------------- SIDEBAR ---------------- */}
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">
            <Zap size={22} fill="currentColor" />
          </div>
          <div>
            <div className="brand-name">GRIDBRAIN</div>
            <div className="brand-caption">MICROGRID INTELLIGENCE</div>
          </div>
        </div>

        <div className="sidebar-label">OPERATION MODE</div>
        <div className="mode-vertical-group">
          <button
            className={`mode-nav-btn ${mode === 'hardware' ? 'active-hardware' : ''}`}
            onClick={() => handleModeChange('hardware')}
          >
            <Radio size={16} />
            <div className="mode-nav-content">
              <strong>Hardware Mode</strong>
              <small>3 Hardware Edge Nodes</small>
            </div>
            {mode === 'hardware' && <span className="active-glow" />}
          </button>

          <button
            className={`mode-nav-btn ${mode === 'simulation' ? 'active-simulation' : ''}`}
            onClick={() => handleModeChange('simulation')}
          >
            <Activity size={16} />
            <div className="mode-nav-content">
              <strong>Simulation Mode</strong>
              <small>5 Wokwi Simulation Nodes</small>
            </div>
            {mode === 'simulation' && <span className="active-glow" />}
          </button>

          <button
            className={`mode-nav-btn ${mode === 'demo' ? 'active-demo' : ''}`}
            onClick={() => handleModeChange('demo')}
          >
            <Layers size={16} />
            <div className="mode-nav-content">
              <strong>Demo Mode</strong>
              <small>Predefined Static Scenarios</small>
            </div>
            {mode === 'demo' && <span className="active-glow" />}
          </button>
        </div>

        <div className="sidebar-label" style={{ marginTop: '24px' }}>
          {mode === 'simulation' ? '5 SIMULATION NODES' : mode === 'demo' ? '3 DEMO NODES' : '3 HARDWARE NODES'}
        </div>
        <div className="nodes-nav-list">
          {nodes.map((node) => {
            const IconComponent = getNodeIcon(node.id)
            const isSelected = selectedNodeId === node.id
            const isIsolated = node.faultAndHealth.isolationState === 'Isolated'
            const isShed = node.electrical.loadState.includes('SHED')
            return (
              <button
                key={node.id}
                className={`node-nav-item ${isSelected ? 'selected' : ''} ${isIsolated ? 'isolated-tag' : ''} ${isShed ? 'shed-tag' : ''}`}
                onClick={() => setSelectedNodeId(node.id)}
              >
                <div className="node-nav-icon">
                  <IconComponent size={18} />
                </div>
                <div className="node-nav-text">
                  <span className="node-nav-title">{node.shortName}</span>
                  <span className="node-nav-sub">{node.role}</span>
                </div>
                <div className="node-nav-badge">
                  {isIsolated ? (
                    <span className="badge-isolated">FAULT</span>
                  ) : isShed ? (
                    <span className="badge-shed">SHED</span>
                  ) : (
                    <span className="badge-health">{node.healthPercent}%</span>
                  )}
                </div>
              </button>
            )
          })}
        </div>

        <div className="sidebar-bottom">
          <div className="safety-card">
            <ShieldCheck size={20} />
            <div>
              <strong>Safety Advisory</strong>
              <p>Independent protection relays trip before software commands.</p>
            </div>
          </div>
          <div className="profile">
            <div className="avatar">GB</div>
            <div>
              <strong>GridBrain System</strong>
              <small>{isBackendConnected ? 'FastAPI Online' : 'Local Fallback'}</small>
            </div>
            <span className={`online-dot ${isBackendConnected ? 'green' : 'amber'}`} />
          </div>
        </div>
      </aside>

      {/* ---------------- MAIN CONTENT ---------------- */}
      <section className="main-content">
        <header className="topbar">
          <div className="breadcrumb">
            GridBrain <ChevronRight size={14} />
            <span className="breadcrumb-current">
              {mode.toUpperCase()} MODE ({mode === 'simulation' ? '5 NODES' : '3 NODES'}) <ChevronRight size={14} />{' '}
              {activeNode ? activeNode.name : 'Overview'}
            </span>
          </div>
          <div className="topbar-right">
            <span className={`source-pill pill-${mode}`}>
              <span className="status-dot" />
              {mode === 'hardware'
                ? 'HARDWARE: 3 EDGE NODES'
                : mode === 'demo'
                  ? `DEMO: ${demoScenario.toUpperCase()} SCENARIO`
                  : `WOKWI SIMULATION: 5 NODES (${wokwiState.grid_condition})`}
            </span>
            {mode === 'simulation' && (
              <button
                className="sim-tune-toggle-btn"
                onClick={() => setShowWokwiConsole(!showWokwiConsole)}
              >
                <Sliders size={15} />
                {showWokwiConsole ? 'Hide Wokwi Knobs' : 'Wokwi 10 Knobs'}
              </button>
            )}
            <button
              className="sim-tune-toggle-btn"
              title={isSimRunning ? 'Pause live stream' : 'Resume live stream'}
              onClick={() => setIsSimRunning(!isSimRunning)}
            >
              {isSimRunning ? <Square size={13} fill="currentColor" /> : <Play size={13} fill="currentColor" />}
              {isSimRunning ? 'Pause' : 'Resume'}
            </button>
            <button className="reset-header-btn" title="Reset system telemetry" onClick={handleReset}>
              <RotateCcw size={15} />
            </button>
          </div>
        </header>

        <div className="page-content">
          {/* ---------------- DEMO MODE ONLY: PREDEFINED STATIC SCENARIOS & TREND ANALYSIS ---------------- */}
          {mode === 'demo' && (
            <div className="demo-mode-container">
              {/* Scenario Selector Row */}
              <div className="demo-scenarios-strip">
                <div className="demo-strip-header">
                  <Layers size={18} />
                  <div>
                    <strong>Demo Mode · Predefined Scenarios</strong>
                    <p>Select a scenario to evaluate static trend shifts and smart-grid reactions:</p>
                  </div>
                </div>
                <div className="scenario-buttons-row">
                  <button
                    className={`scenario-btn ${demoScenario === 'normal' ? 'active' : ''}`}
                    onClick={() => handleScenarioChange('normal')}
                  >
                    <CheckCircle2 size={16} />
                    <div>
                      <span className="sc-name">1. Normal Operation</span>
                      <small>No power surges or demand surge</small>
                    </div>
                  </button>

                  <button
                    className={`scenario-btn ${demoScenario === 'surge' ? 'active' : ''}`}
                    onClick={() => handleScenarioChange('surge')}
                  >
                    <Flame size={16} />
                    <div>
                      <span className="sc-name">2. Sudden Demand Surge</span>
                      <small>Natural calamity or emergency demand peak</small>
                    </div>
                  </button>

                  <button
                    className={`scenario-btn ${demoScenario === 'isolation' ? 'active' : ''}`}
                    onClick={() => handleScenarioChange('isolation')}
                  >
                    <ShieldAlert size={16} />
                    <div>
                      <span className="sc-name">3. Faulty Node Isolation</span>
                      <small>Node fault isolated to protect peripheral grid</small>
                    </div>
                  </button>
                </div>
              </div>

              {/* Predefined Static Trend Changes Analysis Panel */}
              <div className="demo-static-analysis-card">
                <div className="dsa-header">
                  <div className="dsa-title-row">
                    <span className="dsa-tag">PREDEFINED STATIC SCENARIO ANALYSIS</span>
                    <h3>{demoAnalysis.title}</h3>
                    <span className="dsa-sub">{demoAnalysis.subtitle}</span>
                  </div>
                  <div className="dsa-advisory-badge">
                    <ShieldCheck size={14} />
                    <span>{demoAnalysis.advisory}</span>
                  </div>
                </div>

                <p className="dsa-narrative">{demoAnalysis.description}</p>

                <div className="dsa-trends-grid">
                  <div className="dsa-trend-item">
                    <span className="trend-label">Grid Balance Shift</span>
                    <strong className="trend-value">{demoAnalysis.changesInTrends.balance}</strong>
                  </div>

                  <div className="dsa-trend-item">
                    <span className="trend-label">Bus Voltage Trend</span>
                    <strong className="trend-value">{demoAnalysis.changesInTrends.voltageTrend}</strong>
                  </div>

                  <div className="dsa-trend-item">
                    <span className="trend-label">Branch Current Shift</span>
                    <strong className="trend-value">{demoAnalysis.changesInTrends.currentTrend}</strong>
                  </div>

                  <div className="dsa-trend-item">
                    <span className="trend-label">Priority Curtailment</span>
                    <strong className="trend-value">{demoAnalysis.changesInTrends.curtailment}</strong>
                  </div>

                  <div className="dsa-trend-item">
                    <span className="trend-label">Cascade Protection Outcome</span>
                    <strong className="trend-value">{demoAnalysis.changesInTrends.protection}</strong>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ---------------- WOKWI SIMULATOR 5-NODE INTERACTIVE CONSOLE (SIMULATION MODE ONLY) ---------------- */}
          {mode === 'simulation' && showWokwiConsole && (
            <div className="wokwi-console-card">
              <div className="wokwi-console-top">
                <div className="wc-title-wrap">
                  <Terminal size={20} className="icon-blue" />
                  <div>
                    <h3>Wokwi Simulator — 5 Nodes & 10 Potentiometer Inputs</h3>
                    <p>
                      Interact dynamically with the 5 simulated nodes. Adjusting any current or voltage potentiometer
                      immediately recalculates the priority load-shedding hierarchy across all 5 nodes!
                    </p>
                  </div>
                </div>
                <div className="wokwi-cond-badge">
                  <span>GRID CONDITION:</span>
                  <strong className={`cond-${wokwiState.grid_condition.toLowerCase()}`}>
                    {wokwiState.grid_condition}
                  </strong>
                </div>
              </div>

              {/* 5 Nodes Potentiometer Sliders */}
              <div className="wokwi-pots-container" style={{ gridTemplateColumns: 'repeat(5, 1fr)' }}>
                {/* Node 1: Generation Source */}
                <div className="pot-group-card pot-solar">
                  <div className="pot-group-head">
                    <Sun size={15} />
                    <strong>Node 1 (Supply)</strong>
                    <span className="pot-power-badge">{genW} W</span>
                  </div>
                  <div className="pot-sliders-row">
                    <div className="pot-slider-item">
                      <label>
                        Current: <strong>{wokwiState.pots.pot_node1_cur} A</strong>
                      </label>
                      <input
                        type="range"
                        min="0"
                        max="20"
                        step="0.2"
                        value={wokwiState.pots.pot_node1_cur}
                        onChange={(e) => updateWokwiPot({ pot_node1_cur: parseFloat(e.target.value) })}
                      />
                    </div>
                    <div className="pot-slider-item">
                      <label>
                        Voltage: <strong>{wokwiState.pots.pot_node1_volt} V</strong>
                      </label>
                      <input
                        type="range"
                        min="180"
                        max="260"
                        step="1"
                        value={wokwiState.pots.pot_node1_volt}
                        onChange={(e) => updateWokwiPot({ pot_node1_volt: parseFloat(e.target.value) })}
                      />
                    </div>
                  </div>
                </div>

                {/* Node 2: Critical Load */}
                <div className="pot-group-card pot-hospital">
                  <div className="pot-group-head">
                    <HeartPulse size={15} />
                    <strong>Node 2 (Critical)</strong>
                    <span className={`pot-power-badge ${wokwiState.faults['node-2'] ? 'fault' : ''}`}>
                      {wokwiState.faults['node-2'] ? 'FAULT' : `${reqN2} W`}
                    </span>
                  </div>
                  <div className="pot-sliders-row">
                    <div className="pot-slider-item">
                      <label>
                        Current: <strong>{wokwiState.pots.pot_node2_cur} A</strong>
                      </label>
                      <input
                        type="range"
                        min="0"
                        max="20"
                        step="0.2"
                        value={wokwiState.pots.pot_node2_cur}
                        onChange={(e) => updateWokwiPot({ pot_node2_cur: parseFloat(e.target.value) })}
                      />
                    </div>
                    <div className="pot-slider-item">
                      <label>
                        Voltage: <strong>{wokwiState.pots.pot_node2_volt} V</strong>
                      </label>
                      <input
                        type="range"
                        min="180"
                        max="260"
                        step="1"
                        value={wokwiState.pots.pot_node2_volt}
                        onChange={(e) => updateWokwiPot({ pot_node2_volt: parseFloat(e.target.value) })}
                      />
                    </div>
                  </div>
                </div>

                {/* Node 3: Flexible Load 1 */}
                <div className="pot-group-card pot-residential">
                  <div className="pot-group-head">
                    <House size={15} />
                    <strong>Node 3 (Flex 1)</strong>
                    <span className={`pot-power-badge ${wokwiState.load_states['node-3'] === 'SHED' ? 'shed' : ''}`}>
                      {wokwiState.load_states['node-3'] === 'SHED' ? 'SHED' : `${reqN3} W`}
                    </span>
                  </div>
                  <div className="pot-sliders-row">
                    <div className="pot-slider-item">
                      <label>
                        Current: <strong>{wokwiState.pots.pot_node3_cur} A</strong>
                      </label>
                      <input
                        type="range"
                        min="0"
                        max="20"
                        step="0.2"
                        value={wokwiState.pots.pot_node3_cur}
                        onChange={(e) => updateWokwiPot({ pot_node3_cur: parseFloat(e.target.value) })}
                      />
                    </div>
                    <div className="pot-slider-item">
                      <label>
                        Voltage: <strong>{wokwiState.pots.pot_node3_volt} V</strong>
                      </label>
                      <input
                        type="range"
                        min="180"
                        max="260"
                        step="1"
                        value={wokwiState.pots.pot_node3_volt}
                        onChange={(e) => updateWokwiPot({ pot_node3_volt: parseFloat(e.target.value) })}
                      />
                    </div>
                  </div>
                </div>

                {/* Node 4: Flexible Load 2 */}
                <div className="pot-group-card pot-aux">
                  <div className="pot-group-head">
                    <Zap size={15} />
                    <strong>Node 4 (Flex 2)</strong>
                    <span className={`pot-power-badge ${wokwiState.load_states['node-4'] === 'SHED' ? 'shed' : ''}`}>
                      {wokwiState.load_states['node-4'] === 'SHED' ? 'SHED' : `${reqN4} W`}
                    </span>
                  </div>
                  <div className="pot-sliders-row">
                    <div className="pot-slider-item">
                      <label>
                        Current: <strong>{wokwiState.pots.pot_node4_cur} A</strong>
                      </label>
                      <input
                        type="range"
                        min="0"
                        max="20"
                        step="0.2"
                        value={wokwiState.pots.pot_node4_cur}
                        onChange={(e) => updateWokwiPot({ pot_node4_cur: parseFloat(e.target.value) })}
                      />
                    </div>
                    <div className="pot-slider-item">
                      <label>
                        Voltage: <strong>{wokwiState.pots.pot_node4_volt} V</strong>
                      </label>
                      <input
                        type="range"
                        min="180"
                        max="260"
                        step="1"
                        value={wokwiState.pots.pot_node4_volt}
                        onChange={(e) => updateWokwiPot({ pot_node4_volt: parseFloat(e.target.value) })}
                      />
                    </div>
                  </div>
                </div>

                {/* Node 5: High-Demand Load */}
                <div className="pot-group-card pot-aux">
                  <div className="pot-group-head">
                    <Factory size={15} />
                    <strong>Node 5 (Demand)</strong>
                    <span className={`pot-power-badge ${wokwiState.load_states['node-5'] === 'SHED' ? 'shed' : ''}`}>
                      {wokwiState.load_states['node-5'] === 'SHED' ? 'SHED' : `${reqN5} W`}
                    </span>
                  </div>
                  <div className="pot-sliders-row">
                    <div className="pot-slider-item">
                      <label>
                        Current: <strong>{wokwiState.pots.pot_node5_cur} A</strong>
                      </label>
                      <input
                        type="range"
                        min="0"
                        max="20"
                        step="0.2"
                        value={wokwiState.pots.pot_node5_cur}
                        onChange={(e) => updateWokwiPot({ pot_node5_cur: parseFloat(e.target.value) })}
                      />
                    </div>
                    <div className="pot-slider-item">
                      <label>
                        Voltage: <strong>{wokwiState.pots.pot_node5_volt} V</strong>
                      </label>
                      <input
                        type="range"
                        min="180"
                        max="260"
                        step="1"
                        value={wokwiState.pots.pot_node5_volt}
                        onChange={(e) => updateWokwiPot({ pot_node5_volt: parseFloat(e.target.value) })}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Commands & LCD */}
              <div className="wokwi-interactive-dock">
                <div className="cmd-triggers-column">
                  <span className="dock-subtitle">SIMULATED FAULT INJECTION & SCENARIOS:</span>
                  <div className="cmd-btn-row">
                    <button
                      className={`cmd-btn ${wokwiState.faults['node-2'] ? 'active-fault' : ''}`}
                      onClick={() =>
                        sendWokwiCommand(wokwiState.faults['node-2'] ? 'RECOVER node-2' : 'FAULT node-2')
                      }
                    >
                      <AlertTriangle size={13} />
                      {wokwiState.faults['node-2'] ? 'Clear Node 2 Fault' : 'FAULT Node 2'}
                    </button>

                    <button
                      className={`cmd-btn ${wokwiState.faults['node-3'] ? 'active-fault' : ''}`}
                      onClick={() =>
                        sendWokwiCommand(wokwiState.faults['node-3'] ? 'RECOVER node-3' : 'FAULT node-3')
                      }
                    >
                      <AlertTriangle size={13} />
                      {wokwiState.faults['node-3'] ? 'Clear Node 3 Fault' : 'FAULT Node 3'}
                    </button>

                    <button className="cmd-btn" onClick={() => sendWokwiCommand('SCENARIO SURGE')}>
                      <Flame size={13} /> Inject Surge
                    </button>

                    <button className="cmd-btn reset" onClick={() => sendWokwiCommand('RESET')}>
                      <RotateCcw size={13} /> Reset All Knobs
                    </button>
                  </div>
                </div>

                <div className="virtual-lcd-preview">
                  <div className="lcd-header">
                    <span>20x4 CHARACTER LCD PREVIEW</span>
                    <span className="lcd-page-tag">5 NODES</span>
                  </div>
                  <pre className="lcd-text">
{`GRID: ${wokwiState.grid_condition.padEnd(8)}
Gen: ${genW}W Req: ${totalReqW}W
Eff: ${Math.round(totalDemand * 1000)}W Sur: ${balance >= 0 ? '+' : ''}${Math.round(balance * 1000)}W
Faults:${Object.values(wokwiState.faults).filter(Boolean).length}  Shed:${wokwiState.load_states['node-3'] === 'SHED' ? 'N3 ' : ''}${wokwiState.load_states['node-4'] === 'SHED' ? 'N4' : ''}`}
                  </pre>
                </div>
              </div>
            </div>
          )}

          {/* ---------------- HARDWARE MODE BANNER (HARDWARE MODE ONLY) ---------------- */}
          {mode === 'hardware' && (
            <div className="hardware-spec-banner">
              <div className="hw-banner-icon">
                <Cpu size={24} />
              </div>
              <div className="hw-banner-body">
                <div className="hw-banner-title">
                  Hardware Mode Active · 3 Physical Microcontroller Nodes
                  <span className="hw-live-badge">SERIAL BRIDGE READY</span>
                </div>
                <p>
                  Listening for <strong>Node 1 (ESP32-S3 N16R8)</strong> coordinator, <strong>Node 2 (ESP8266)</strong>, and{' '}
                  <strong>Node 3 (Arduino Uno + ACS712)</strong> telemetry via <code>/api/hardware/telemetry</code>.
                </p>
              </div>
            </div>
          )}

          {/* ---------------- NODE SWITCHER TABS ---------------- */}
          <div
            className="node-tabs-container"
            style={{ gridTemplateColumns: mode === 'simulation' ? 'repeat(5, 1fr)' : 'repeat(3, 1fr)' }}
          >
            {nodes.map((node) => {
              const IconComp = getNodeIcon(node.id)
              const isActive = selectedNodeId === node.id
              const isIso = node.faultAndHealth.isolationState === 'Isolated'
              const isShed = node.electrical.loadState.includes('SHED')
              return (
                <button
                  key={node.id}
                  className={`node-tab-card ${isActive ? 'active' : ''} ${isIso ? 'tab-faulted' : ''} ${isShed ? 'tab-shed' : ''}`}
                  onClick={() => setSelectedNodeId(node.id)}
                >
                  <div className="node-tab-head">
                    <div className="tab-icon-wrap">
                      <IconComp size={18} />
                    </div>
                    <div className="tab-meta">
                      <h3>{node.shortName}</h3>
                      <span className="tab-mcu">{node.mcu.split(' ')[0]}</span>
                    </div>
                  </div>
                  <div className="node-tab-stats">
                    <div className="tab-stat-item">
                      <span className="ts-label">Power</span>
                      <span className="ts-val">{node.electrical.power} kW</span>
                    </div>
                    <div className="tab-stat-item">
                      <span className="ts-label">Health</span>
                      <span className={`ts-val ${node.healthPercent < 80 ? 'warn' : 'good'}`}>
                        {node.healthPercent}%
                      </span>
                    </div>
                    <div className="tab-stat-item">
                      <span className="ts-label">State</span>
                      <span
                        className={`ts-badge ${isIso ? 'badge-iso' : isShed ? 'badge-shed-status' : 'badge-ok'}`}
                      >
                        {isIso ? 'FAULT' : isShed ? 'SHED' : node.faultAndHealth.isolationState}
                      </span>
                    </div>
                  </div>
                </button>
              )
            })}
          </div>

          {/* ---------------- SELECTED NODE HERO ANALYSIS ---------------- */}
          {activeNode && (
            <div className="node-hero-card">
              <div className="hero-left">
                <div className="hero-eyebrow">
                  <span className="live-indicator-dot" />
                  OVERALL NODE ANALYSIS · {activeNode.role.toUpperCase()}
                </div>
                <h2 className="hero-title">{activeNode.name}</h2>
                <p className="hero-desc">{activeNode.description}</p>

                <div className="specific-visuals-grid">
                  <div className="spec-item">
                    <span className="spec-label">Assigned Role</span>
                    <strong className="spec-value text-accent">{activeNode.role}</strong>
                  </div>
                  <div className="spec-item">
                    <span className="spec-label">Target Controller</span>
                    <strong className="spec-value">{activeNode.mcu}</strong>
                  </div>
                  <div className="spec-item">
                    <span className="spec-label">Telemetry Status</span>
                    <strong className="spec-value text-green">{activeNode.status.toUpperCase()}</strong>
                  </div>
                  <div className="spec-item">
                    <span className="spec-label">Load Dispatch</span>
                    <strong className="spec-value text-blue">{activeNode.electrical.loadState}</strong>
                  </div>
                </div>
              </div>

              <div className="hero-health-meter">
                <div className="health-circle-outer">
                  <div className="health-circle-inner">
                    <span className="health-percent-num">{activeNode.healthPercent}%</span>
                    <span className="health-percent-label">Node Health</span>
                  </div>
                </div>
                <div className="health-meter-footer">
                  <div className="health-bar-bg">
                    <div
                      className={`health-bar-fill ${activeNode.healthPercent < 75 ? 'danger' : activeNode.healthPercent < 90 ? 'warning' : 'optimal'}`}
                      style={{ width: `${activeNode.healthPercent}%` }}
                    />
                  </div>
                  <small className="mcu-tag">
                    <Cpu size={13} /> {activeNode.mcu}
                  </small>
                </div>
              </div>
            </div>
          )}

          {/* ---------------- MAIN PARAMETERS 3-COLUMN GRID ---------------- */}
          {activeNode && (
            <div className="node-parameters-grid">
              {/* 1. Electrical Parameters */}
              <div className="param-card">
                <div className="param-card-header">
                  <div className="param-header-title">
                    <Zap size={18} className="icon-gold" />
                    <span>Electrical Parameters</span>
                  </div>
                  <span className="live-badge">MEASURED</span>
                </div>
                <div className="param-values-list">
                  <div className="param-row">
                    <span className="param-label">Current in Node</span>
                    <strong className="param-value text-blue">
                      {activeNode.electrical.current} {activeNode.electrical.currentUnit}
                    </strong>
                  </div>
                  <div className="param-row">
                    <span className="param-label">Voltage through Node</span>
                    <strong className="param-value">
                      {activeNode.electrical.voltage} {activeNode.electrical.voltageUnit}
                    </strong>
                  </div>
                  <div className="param-row">
                    <span className="param-label">Active Power</span>
                    <strong className="param-value text-purple">
                      {activeNode.electrical.power} {activeNode.electrical.powerUnit}
                    </strong>
                  </div>
                  <div className="param-row">
                    <span className="param-label">Load State</span>
                    <span
                      className={`load-state-pill ${activeNode.electrical.loadState.includes('SHED') ? 'pill-shed' : ''}`}
                    >
                      {activeNode.electrical.loadState}
                    </span>
                  </div>
                </div>
              </div>

              {/* 2. Fault & Health Parameters */}
              <div className="param-card">
                <div className="param-card-header">
                  <div className="param-header-title">
                    <ShieldAlert size={18} className="icon-red" />
                    <span>Fault & Health Parameters</span>
                  </div>
                  <span className="dev-badge">FAULT METER</span>
                </div>
                <div className="param-values-list">
                  <div className="param-row">
                    <span className="param-label">Anomaly Score</span>
                    <div className="anomaly-score-cluster">
                      <strong
                        className={`param-value ${activeNode.faultAndHealth.anomalyScore > 60 ? 'text-red' : activeNode.faultAndHealth.anomalyScore > 25 ? 'text-amber' : 'text-green'}`}
                      >
                        {activeNode.faultAndHealth.anomalyScore} / 100
                      </strong>
                      <div className="mini-anomaly-bar">
                        <div
                          className={`mini-anomaly-fill ${activeNode.faultAndHealth.anomalyScore > 60 ? 'fill-red' : activeNode.faultAndHealth.anomalyScore > 25 ? 'fill-amber' : 'fill-green'}`}
                          style={{ width: `${Math.min(100, activeNode.faultAndHealth.anomalyScore)}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="param-row">
                    <span className="param-label">Isolation State</span>
                    <span
                      className={`isolation-pill ${activeNode.faultAndHealth.isolationState === 'Isolated' ? 'state-isolated' : activeNode.faultAndHealth.isolationState.includes('Shed') ? 'state-pending' : 'state-connected'}`}
                    >
                      {activeNode.faultAndHealth.isolationState}
                    </span>
                  </div>

                  <div className="param-row">
                    <span className="param-label">Recovery State</span>
                    <span className="recovery-pill">
                      {activeNode.faultAndHealth.recoveryState}
                    </span>
                  </div>

                  <div className="fault-footnote">
                    <CircleAlert size={13} />
                    <span>Evaluated against harmonic thresholds & breaker status</span>
                  </div>
                </div>
              </div>

              {/* 3. Local Decision Parameters */}
              <div className="param-card">
                <div className="param-card-header">
                  <div className="param-header-title">
                    <Gauge size={18} className="icon-green" />
                    <span>Local Decision Parameters</span>
                  </div>
                  <span className="advisory-badge">POLICY</span>
                </div>
                <div className="param-values-list">
                  <div className="param-row">
                    <span className="param-label">Required Load</span>
                    <strong className="param-value">
                      {activeNode.localDecision.requiredLoad} {activeNode.localDecision.requiredLoadUnit}
                    </strong>
                  </div>

                  <div className="param-row">
                    <span className="param-label">Assigned Priority</span>
                    <span className="priority-pill">
                      {activeNode.localDecision.assignedPriority}
                    </span>
                  </div>

                  <div className="recommendation-box">
                    <div className="rec-header">
                      <Sparkles size={14} />
                      <span>Recommended Action (Advisory)</span>
                    </div>
                    <p className="rec-text">{activeNode.localDecision.recommendedAction}</p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ---------------- CHARTS SECTION ---------------- */}
          {activeNode && (
            <div className="charts-section-grid">
              {/* 1. Nodes Pie Chart */}
              <div className="chart-panel">
                <div className="chart-panel-header">
                  <div>
                    <h3>
                      Nodes Relations ({mode === 'simulation' ? '5 Simulated Nodes' : '3 Nodes'})
                    </h3>
                    <p>Power distribution and relation across nodes</p>
                  </div>
                </div>

                <div className="pie-chart-container">
                  <ResponsiveContainer width="100%" height={260}>
                    <PieChart>
                      <Pie
                        data={pieData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        outerRadius={88}
                        innerRadius={50}
                        paddingAngle={3}
                      >
                        {pieData.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={entry.color} stroke="#0e1017" strokeWidth={2} />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(val: any) => [`${val} kW`, 'Power']}
                        contentStyle={{
                          backgroundColor: '#171a25',
                          border: '1px solid #2d3345',
                          borderRadius: '8px',
                          color: '#f0f3fa',
                        }}
                      />
                      <Legend />
                    </PieChart>
                  </ResponsiveContainer>
                </div>

                <div className="pie-footer-stats">
                  <div className="p-stat">
                    <span>Supply Capacity</span>
                    <strong>{totalSupply} kW</strong>
                  </div>
                  <div className="p-stat">
                    <span>Total Demand</span>
                    <strong>{totalDemand} kW</strong>
                  </div>
                  <div className="p-stat">
                    <span>Net Balance</span>
                    <strong
                      className={balance >= 0 ? 'text-green' : 'text-red'}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                    >
                      {balance >= 0 ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
                      {balance >= 0 ? `+${balance}` : balance} kW
                    </strong>
                  </div>
                </div>
              </div>

              {/* 2. Line Chart - Trending of the selected node */}
              <div className="chart-panel">
                <div className="chart-panel-header">
                  <div>
                    <h3>Trending: {activeNode.shortName}</h3>
                    <p>Real-time telemetry trend of Current (A) and Power (kW)</p>
                  </div>
                  <div className="chart-metric-tags">
                    <span className="metric-tag tag-current">Current (A)</span>
                    <span className="metric-tag tag-power">Power (kW)</span>
                  </div>
                </div>

                <div className="line-chart-container">
                  <ResponsiveContainer width="100%" height={260}>
                    <LineChart data={activeNode.history} margin={{ top: 10, right: 15, left: -10, bottom: 0 }}>
                      <XAxis
                        dataKey="time"
                        stroke="#565f76"
                        fontSize={11}
                        tickLine={false}
                      />
                      <YAxis
                        stroke="#565f76"
                        fontSize={11}
                        tickLine={false}
                        domain={['auto', 'auto']}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#171a25',
                          border: '1px solid #2d3345',
                          borderRadius: '8px',
                          color: '#f0f3fa',
                        }}
                      />
                      <Line
                        type="monotone"
                        dataKey="current"
                        name="Current (A)"
                        stroke="#38bdf8"
                        strokeWidth={2.5}
                        dot={false}
                        activeDot={{ r: 5 }}
                      />
                      <Line
                        type="monotone"
                        dataKey="power"
                        name="Power (kW)"
                        stroke="#a78bfa"
                        strokeWidth={2.5}
                        dot={false}
                        activeDot={{ r: 5 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>

                <div className="trending-footer-bar">
                  <TrendingUp size={15} />
                  <span>
                    Continuous telemetry stream · Active voltage:{' '}
                    {activeNode.electrical.voltage}V
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* ---------------- GENERATIVE AI ANALYSIS (2-3 LINES) ---------------- */}
          {activeNode && (
            <div className="ai-analysis-card">
              <div className="ai-card-glow" />
              <div className="ai-card-top">
                <div className="ai-badge">
                  <Sparkles size={16} />
                  <span>GENERATIVE AI TELEMETRY ANALYSIS</span>
                </div>
                <div className="ai-meta">
                  <Clock3 size={14} />
                  <span>Synthesized from MCU {activeNode.mcu} input sensors</span>
                </div>
              </div>
              <div className="ai-card-content">
                <p className="ai-analysis-text">{activeNode.aiAnalysis}</p>
              </div>
              <div className="ai-card-footer">
                <span className="ai-chip">Model: GridBrain Synthesizer</span>
                <span className="ai-chip">Node ID: {activeNode.id}</span>
                <span className="ai-chip">Mode: {mode.toUpperCase()}</span>
              </div>
            </div>
          )}

          {/* ---------------- EVENTS LOG ---------------- */}
          <div className="events-panel-card">
            <div className="events-panel-header">
              <div className="ep-title">
                <Activity size={18} />
                <span>System Event Log & Telemetry Activity</span>
              </div>
              <span className="ep-count">{events.length} records</span>
            </div>
            <div className="events-table-scroller">
              {events.slice(0, 5).map((evt) => (
                <div key={evt.id} className={`event-log-row evt-${evt.severity}`}>
                  <span className={`event-sev-badge ${evt.severity}`}>
                    {evt.severity.toUpperCase()}
                  </span>
                  <span className="evt-time">{evt.timestamp.split('T')[1]?.slice(0, 8)}</span>
                  <span className="evt-cat">{evt.category}</span>
                  <span className="evt-msg">{evt.message}</span>
                </div>
              ))}
            </div>
          </div>

          <footer className="page-footer">
            <span>
              GRIDBRAIN POWER INTELLIGENCE <span className="footer-separator">/</span> RESILIENT MICROGRID CONTROLLER
            </span>
            <span>
              <ShieldCheck size={14} /> 3 Hardware Nodes · 5 Simulation Nodes · 3 Demo Scenarios
            </span>
          </footer>
        </div>
      </section>
    </main>
  )
}
