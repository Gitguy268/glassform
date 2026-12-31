import { useState } from 'react'

// The examples come from the readmes, where they are tested, so the site cannot fall behind.
const readmes = import.meta.glob<string>(
  ['../../../../{bindings,ports,packages,crates}/*/README.md'],
  { query: '?raw', import: 'default', eager: true },
)

const GROUPS: Array<{ title: string; about: string; items: Array<[label: string, folder: string]> }> = [
  {
    title: 'Languages',
    about: 'The Rust engine draws glass onto an image on the CPU. The other languages call the same engine, so they give the same picture.',
    items: [
      ['Rust', 'crates/glassform'], ['Python', 'bindings/python'], ['Go', 'bindings/go'], ['C and C++', 'bindings/c'], ['C#', 'bindings/dotnet'],
      ['Java', 'bindings/java'], ['Ruby', 'bindings/ruby'], ['PHP', 'bindings/php'], ['Zig', 'bindings/zig'],
    ],
  },
  {
    title: 'Apps and games',
    about: 'Live glass on the GPU, one shape per element. SwiftUI uses Apple’s own glass where the system has it.',
    items: [['SwiftUI', 'ports/swift'], ['Compose', 'ports/compose'], ['Flutter', 'ports/flutter'], ['Godot', 'ports/godot'], ['Bevy', 'crates/glassform-bevy']],
  },
  {
    title: 'Web',
    about: 'Glass over an ordinary page. The lens works in Chromium; Tailwind and plain classes have none. Install from a clone of the repository.',
    items: [
      ['HTML', 'packages/css'], ['Vue', 'packages/vue'], ['Svelte', 'packages/svelte'], ['Solid', 'packages/solid'],
      ['Angular', 'packages/angular'], ['Tailwind', 'packages/tailwind'],
    ],
  },
]

/** The code blocks below a heading, up to the next one. */
function examples(readme: string, heading: string) {
  const section = readme.split(`\n## ${heading}\n`)[1]?.split(/\n##+ /)[0] ?? ''
  return [...section.matchAll(/```\S*\n([\s\S]*?)\n```/g)].map((match) => match[1])
}

function Code({ children }: { children: string }) {
  const [copied, setCopied] = useState(false)
  const copy = () => navigator.clipboard.writeText(children).then(() => {
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }, () => {})
  return (
    <div className="code">
      <pre tabIndex={0}>{children}</pre>
      <button type="button" onClick={copy} aria-live="polite">{copied ? 'Copied' : 'Copy'}</button>
    </div>
  )
}

function Group({ title, about, items }: (typeof GROUPS)[number]) {
  const [[label, folder], setItem] = useState(items[0])
  const readme = readmes[`../../../../${folder}/README.md`]
  const install = examples(readme, 'Install')
  const url = `https://github.com/Gitguy268/glassform/tree/main/${folder}`
  return (
    <section aria-label={title}>
      <h2>{title}</h2>
      <p>{about}</p>
      <div className="choices">
        {items.map((item) => (
          <button key={item[0]} type="button" aria-pressed={item[0] === label} onClick={() => setItem(item)}>{item[0]}</button>
        ))}
      </div>
      <h3>Install</h3>
      {install.map((code) => <Code key={code}>{code}</Code>)}
      <p className="muted"><a href={url}>The {label} readme</a> has all steps and limits.</p>
      <h3>Use</h3>
      {examples(readme, 'Use').map((code) => <Code key={code}>{code}</Code>)}
    </section>
  )
}

export default function Languages() {
  return (
    <div className="page">
      <h1>Languages</h1>
      <p className="lede">
        The same glass outside the browser and in other frameworks. Everything uses one measured recipe, and
        the <a href="#/fidelity">Fidelity page</a> shows how close each renderer gets. Nothing is in a package registry yet, so you install from GitHub.
      </p>
      {GROUPS.map((group) => <Group key={group.title} {...group} />)}
    </div>
  )
}
