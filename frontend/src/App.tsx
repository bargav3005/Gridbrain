import { useEffect, useMemo, useState } from 'react'
import {
  Activity, ArrowDownRight, ArrowUpRight, BatteryCharging, Building2,
  CheckCircle2, CircleAlert, Clock3, Cpu, HeartPulse, House, Network,
  Play, Radio, RotateCcw, ShieldCheck, Square, Zap
} from 'lucide-react'
import './App.css'

type Mode = 'simulation' | 'hardware'

function App() {
  const [mode, setMode] = useState<Mode>('simulation')
  const [running, setRunning] = useState(false)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    if (!running || mode !== 'simulation') return
    const timer = window.setInterval(() => setTick(value => value + 1), 2000)
    return () => window.clearInterval(timer)
  }, [running, mode])

  const telemetry = useMemo(() => {
    const supply = 45 + Math.sin(tick / 3) * 4
    const hospital = 18 + Math.sin(tick / 2) * 2
    const residential = 15 + Math.cos(tick / 3) * 3
    return {
      supply: Number(supply.toFixed(1)),
      hospital: Number(hospital.toFixed(1)),
      residential: Number(residential.toFixed(1)),
      balance: Number((supply - hospital - residential).toFixed(1))
    }
  }, [tick])

  const isSimulation = mode === 'simulation'
  const balance = isSimulation ? telemetry.balance : null
  const totalDemand = isSimulation
    ? Number((telemetry.hospital + telemetry.residential).toFixed(1))
    : null

  const resetSimulation = () => {
    setRunning(false)
    setTick(0)
  }

  const nodes = [
    {
      name: 'Central Control Unit',
      subtitle: 'Power coordination',
      icon: Cpu,
      value: isSimulation ? `${telemetry.supply} kW` : '—',
      metric: 'Available supply',
      status: isSimulation ? 'Simulated' : 'Not connected',
      detail: isSimulation ? 'Source node' : 'Awaiting hardware telemetry',
      color: 'violet'
    },
    {
      name: 'Hospital',
      subtitle: 'Critical infrastructure',
      icon: HeartPulse,
      value: isSimulation ? `${telemetry.hospital} kW` : '—',
      metric: 'Power demand',
      status: isSimulation ? 'Simulated' : 'Not connected',
      detail: 'Priority: Critical',
      color: 'red'
    },
    {
      name: 'Residential Area',
      subtitle: 'Community power',
      icon: House,
      value: isSimulation ? `${telemetry.residential} kW` : '—',
      metric: 'Power demand',
      status: isSimulation ? 'Simulated' : 'Not connected',
      detail: 'Priority: Residential',
      color: 'blue'
    }
  ]

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark"><Zap size={23} fill="currentColor" /></div>
          <div>
            <div className="brand-name">GRIDBRAIN</div>
            <div className="brand-caption">POWER INTELLIGENCE</div>
          </div>
        </div>

        <div className="sidebar-label">WORKSPACE</div>
        <div className="nav-item active"><Activity size={18} /> Overview</div>
        <div className="nav-item"><Network size={18} /> Network nodes <span className="nav-count">3</span></div>
        <div className="nav-item"><CircleAlert size={18} /> Events & alerts</div>

        <div className="sidebar-bottom">
          <div className="safety-card">
            <ShieldCheck size={20} />
            <div>
              <strong>Safety first</strong>
              <p>Advisory prototype only. No mains control.</p>
            </div>
          </div>
          <div className="profile">
            <div className="avatar">GB</div>
            <div><strong>GridBrain</strong><small>Development build</small></div>
            <span className="online-dot" />
          </div>
        </div>
      </aside>

      <section className="main-content">
        <header className="topbar">
          <div className="breadcrumb">Workspace <span>/</span> Overview</div>
          <div className="topbar-right">
            <span className={`source-pill ${isSimulation ? 'simulated' : 'disconnected'}`}>
              <span className="status-dot" />
              {isSimulation ? 'SIMULATED DATA' : 'HARDWARE OFFLINE'}
            </span>
            <div className="user-avatar">GB</div>
          </div>
        </header>

        <div className="page-content">
          <section className="welcome-row">
            <div>
              <div className="eyebrow"><span className="eyebrow-line" /> RESILIENT ENERGY MANAGEMENT</div>
              <h1>Power overview<span>.</span></h1>
              <p className="page-description">Monitor node telemetry, understand power availability, and review system events.</p>
            </div>
            <div className="mode-switch">
              <button className={isSimulation ? 'mode-button selected' : 'mode-button'} onClick={() => { setMode('simulation'); setRunning(false) }}>
                <Activity size={16} /> Simulation
              </button>
              <button className={!isSimulation ? 'mode-button selected' : 'mode-button'} onClick={() => { setMode('hardware'); setRunning(false) }}>
                <Radio size={16} /> Hardware
              </button>
            </div>
          </section>

          <div className={`notice ${isSimulation ? 'notice-info' : 'notice-warning'}`}>
            {isSimulation ? <Activity size={18} /> : <Radio size={18} />}
            <div>
              <strong>{isSimulation ? 'Simulation environment active' : 'Hardware connection not established'}</strong>
              <p>{isSimulation
                ? 'All readings are generated locally for interface testing. They are not measurements from physical equipment.'
                : 'No hardware adapter is connected yet. Live measurements will appear here after integration.'}</p>
            </div>
          </div>

          <section className="section-heading">
            <div><h2>System snapshot</h2><p>Live overview of the three energy nodes</p></div>
            <div className="telemetry-time"><Clock3 size={15} /> {isSimulation ? `Simulation tick ${tick}` : 'No telemetry received'}</div>
          </section>

          <section className="node-grid">
            {nodes.map((node, index) => {
              const Icon = node.icon
              return (
                <article className="node-card" key={node.name}>
                  <div className="node-card-top">
                    <div className={`node-icon ${node.color}`}><Icon size={21} /></div>
                    <span className={`node-status ${isSimulation ? 'status-sim' : 'status-off'}`}>
                      <span className="status-dot" />{node.status}
                    </span>
                  </div>
                  <h3>{node.name}</h3>
                  <p className="node-subtitle">{node.subtitle}</p>
                  <div className="node-value">{node.value}</div>
                  <div className="node-metric">{node.metric}</div>
                  <div className="node-card-footer">
                    <span>{node.detail}</span>
                    <span className="node-number">0{index + 1}</span>
                  </div>
                </article>
              )
            })}
          </section>

          <section className="metrics-grid">
            <article className="metric-card balance-card">
              <div className="metric-card-heading"><span>SUPPLY / DEMAND BALANCE</span><div className="metric-icon"><Zap size={18} /></div></div>
              <div className="metric-main">
                <strong>{balance === null ? '—' : `${balance > 0 ? '+' : ''}${balance} kW`}</strong>
                {balance !== null && <span className={`balance-tag ${balance >= 0 ? 'surplus' : 'deficit'}`}>{balance >= 0 ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}{balance >= 0 ? 'Surplus' : 'Deficit'}</span>}
              </div>
              <div className="balance-bar"><div style={{ width: balance === null ? '0%' : `${Math.min(100, Math.max(0, (telemetry.supply / Math.max(telemetry.supply, totalDemand ?? 1)) * 100))}%` }} /></div>
              <div className="metric-foot"><span>Supply <b>{isSimulation ? `${telemetry.supply} kW` : '—'}</b></span><span>Demand <b>{totalDemand === null ? '—' : `${totalDemand} kW`}</b></span></div>
            </article>

            <article className="metric-card">
              <div className="metric-card-heading"><span>NETWORK CONNECTIVITY</span><div className="metric-icon green"><Network size={18} /></div></div>
              <div className="metric-main"><strong>{isSimulation ? '3 / 3' : '0 / 3'}</strong><span className={`connection-tag ${isSimulation ? 'connected' : 'offline'}`}>{isSimulation ? <CheckCircle2 size={14} /> : <CircleAlert size={14} />}{isSimulation ? 'Simulated' : 'Offline'}</span></div>
              <p className="metric-description">{isSimulation ? 'Three virtual nodes are available in the local simulation.' : 'Waiting for a hardware communication adapter.'}</p>
              <div className="mini-node-row"><span className={isSimulation ? 'mini-on' : ''} /><span className={isSimulation ? 'mini-on' : ''} /><span className={isSimulation ? 'mini-on' : ''} /><small>{isSimulation ? 'Virtual nodes' : 'No active nodes'}</small></div>
            </article>
          </section>

          <section className="bottom-grid">
            <article className="panel simulation-panel">
              <div className="panel-heading"><div><h2>Simulation controls</h2><p>Control the local mock telemetry stream</p></div><div className="panel-icon"><Activity size={19} /></div></div>
              <div className="simulation-status"><span className={`pulse-dot ${running && isSimulation ? 'pulsing' : ''}`} /><div><strong>{isSimulation ? (running ? 'Simulation running' : 'Simulation paused') : 'Simulation inactive'}</strong><small>{isSimulation ? (running ? 'New readings every 2 seconds' : 'Start to generate changing readings') : 'Switch to Simulation Mode to run'}</small></div></div>
              <div className="control-buttons">
                <button className="primary-button" disabled={!isSimulation || running} onClick={() => setRunning(true)}><Play size={16} fill="currentColor" /> Start</button>
                <button className="secondary-button" disabled={!isSimulation || !running} onClick={() => setRunning(false)}><Square size={15} fill="currentColor" /> Stop</button>
                <button className="secondary-button reset-button" disabled={!isSimulation} onClick={resetSimulation}><RotateCcw size={15} /> Reset</button>
              </div>
              <div className="simulation-foot"><BatteryCharging size={15} /> Local demo only <span>•</span> No physical equipment controlled</div>
            </article>

            <article className="panel events-panel">
              <div className="panel-heading"><div><h2>Event history</h2><p>System notices and recent activity</p></div><div className="event-count">{isSimulation ? '02' : '01'}</div></div>
              <div className="event-list">
                <div className="event-item"><div className="event-symbol event-blue"><Activity size={16} /></div><div className="event-body"><strong>{isSimulation ? 'Simulation environment ready' : 'Hardware adapter unavailable'}</strong><p>{isSimulation ? 'Mock telemetry source initialized.' : 'Waiting for hardware integration.'}</p></div><time>Now</time></div>
                <div className="event-item"><div className="event-symbol event-green"><CheckCircle2 size={16} /></div><div className="event-body"><strong>Safety checks</strong><p>Dashboard is in monitoring-only mode.</p></div><time>System</time></div>
                {isSimulation && tick > 0 && <div className="event-item"><div className="event-symbol event-blue"><Activity size={16} /></div><div className="event-body"><strong>Telemetry updated</strong><p>Simulated node readings refreshed.</p></div><time>Tick {tick}</time></div>}
              </div>
            </article>
          </section>

          <footer className="page-footer"><span>GRIDBRAIN <span className="footer-separator">/</span> PROTOTYPE BUILD</span><span><ShieldCheck size={14} /> Advisory only · Electrical protection must remain independent</span></footer>
        </div>
      </section>
    </main>
  )
}

export default App