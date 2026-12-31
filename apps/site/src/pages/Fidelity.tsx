import { useEffect, useState } from 'react'

type Score = { ssim: number; meanDeltaE: number; under2: number }
type Report = {
  date: string
  macOS?: string
  engines: Record<string, { backend: string; mean?: Score }>
  scenes: Array<{ id: string; scores: Record<string, Score> }>
}

const ENGINE_LABELS: Record<string, string> = {
  'chromium-webgpu': 'Chromium · WebGPU',
  'chromium-webgl2': 'Chromium · WebGL2',
  'chromium-css': 'Chromium · CSS tier',
  'chromium-css-blur': 'CSS tier without refraction',
  firefox: 'Firefox · WebGL2',
  webkit: 'Safari (WebKit)',
  'chromium-css-classes': 'CSS classes and Tailwind',
}

const PORT_LABELS: Record<string, string> = {
  rust: 'Rust, and the languages that call it',
  swift: 'SwiftUI before macOS 26',
  compose: 'Compose on the desktop',
  'compose-android': 'Compose for Android, shader run on the desktop',
  flutter: 'Flutter',
  godot: 'Godot',
  bevy: 'Bevy',
}

function Scores({ report, labels, first }: { report: Report; labels: Record<string, string>; first: string }) {
  return (
    <div className="table-wrap">
      <table>
        <thead><tr><th>{first}</th><th>Mean SSIM</th><th>Mean ΔE2000</th><th>Pixels under ΔE 2</th></tr></thead>
        <tbody>
          {Object.entries(labels).map(([name, label]) => {
            const mean = report.engines[name]?.mean
            return mean && (
              <tr key={name}>
                <td>{label}</td>
                <td>{mean.ssim.toFixed(4)}</td>
                <td>{mean.meanDeltaE.toFixed(2)}</td>
                <td>{(mean.under2 * 100).toFixed(1)} %</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

export default function Fidelity() {
  const [report, setReport] = useState<Report | null | 'missing'>(null)
  useEffect(() => {
    fetch('./fidelity/report.json')
      .then((r) => (r.ok ? r.json() : 'missing'))
      .then((data) => setReport(data === 'missing' || data.status === 'pending' ? 'missing' : data))
      .catch(() => setReport('missing'))
  }, [])

  return (
    <div className="page">
      <h1>How close is it to native?</h1>
      <p className="lede">
        “Identical to Apple’s glass” is a claim you can only make with a measurement, so glassform measures. A small SwiftUI app renders fixed scenes with{' '}
        <code>.glassEffect()</code> in an active macOS window and captures them. The web renders the same scenes, and every backend is scored inside the glass area
        (plus a 24 px halo) with SSIM and CIEDE2000 colour difference.
      </p>

      {report === null && <p className="muted">Loading the latest report…</p>}
      {report === 'missing' && (
        <div className="card">
          <h3>No native captures published yet</h3>
          <p>Run <code>fidelity/native/capture.sh</code>, <code>score.mjs</code> and <code>publish-report.mjs</code> to create them.</p>
        </div>
      )}
      {report && report !== 'missing' && (
        <>
          <p className="muted">Report from {report.date}{report.macOS ? `, native captures on macOS ${report.macOS}` : ''}.</p>
          <h2>In the browser</h2>
          <Scores report={report} labels={ENGINE_LABELS} first="Engine" />
          <h2>Languages, apps and games</h2>
          <Scores report={report} labels={PORT_LABELS} first="Renderer" />
          <p className="muted">The app and game renderers draw one shape per element, so their score leaves out the scene with melting shapes. All were
            drawn on a Mac; none has run on a phone.</p>
          <h2>Scenes</h2>
          <div className="fid-grid">
            {report.scenes.map((scene) => (
              <figure key={scene.id}>
                <img src={`./fidelity/native/${scene.id}.webp`} alt={`Native SwiftUI glass: ${scene.id}`} loading="lazy" />
                <img src={`./fidelity/web/${scene.id}.webp`} alt={`glassform: ${scene.id}`} loading="lazy" />
                <figcaption>{scene.id}<br />{Object.entries(ENGINE_LABELS).filter(([e]) => scene.scores[e]).map(([e, label]) => `${label}: ${scene.scores[e].ssim.toFixed(3)}`).join(' · ')}</figcaption>
              </figure>
            ))}
          </div>
        </>
      )}

      <h2>Native filter values</h2>
      <p>Read from the <code>glassBackground</code> filter behind SwiftUI&rsquo;s <code>.glassEffect()</code> on macOS 27.2.1. The presets use these face values, except for clear glass, where a saturation of 1.11 matched the captures better than 1.06:</p>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Preset</th><th>Lens strength</th><th>Lens depth</th><th>Face white / black</th><th>Saturation</th><th>Max luma</th></tr></thead>
          <tbody>
            <tr><td>Regular, light</td><td>½ of the short side, up to 60 pt</td><td>¼, up to 20 pt</td><td>1.03 / 0.40</td><td>1.2</td><td>0.94</td></tr>
            <tr><td>Regular, dark</td><td>½, up to 60 pt</td><td>¼, up to 20 pt</td><td>1.125 / 0.125</td><td>1.3</td><td>0.60 (0.35 on large shapes)</td></tr>
            <tr><td>Clear</td><td>0.65, up to 60 pt</td><td>0.36, up to 20 pt</td><td>1.08 / 0.125</td><td>1.06</td><td>1</td></tr>
          </tbody>
        </table>
      </div>
      <p className="muted">Clear glass is the same in light and dark mode. There is no chromatic aberration. What the filter does not say (the blur layers, rim light,
        corner shape, size rules and shadow) was measured from captures of test charts.</p>
      <details>
        <summary>Method and limits</summary>
        <p>Scores cover 41 scenes: capsule, button, card and circle shapes; regular and clear; light and dark; seven backgrounds; three tints; one merge.
          Glass in an inactive window looks different (greyer, no rim light) and is not covered. Apple can change the look between OS releases, so the report
          states the macOS version. The CSS tier is scored in Chromium only, once with its SVG filter and once without, which is what Safari and Firefox get.</p>
      </details>
    </div>
  )
}
