import { useRef, useState } from 'react'
import { Bold, Code2, Heading2, Italic, Link2, List, ListOrdered, Quote, Strikethrough } from 'lucide-react'
import { renderMarkdown } from '../lib/markdown'

const TOOLS = [
  { label: 'Heading', icon: Heading2, before: '## ', after: '' },
  { label: 'Bold', icon: Bold, before: '**', after: '**' },
  { label: 'Italic', icon: Italic, before: '_', after: '_' },
  { label: 'Strikethrough', icon: Strikethrough, before: '~~', after: '~~' },
  { label: 'Quote', icon: Quote, before: '> ', after: '' },
  { label: 'Code', icon: Code2, before: '`', after: '`' },
  { label: 'Link', icon: Link2, before: '[', after: '](https://)' },
  { label: 'Bulleted list', icon: List, before: '- ', after: '' },
  { label: 'Numbered list', icon: ListOrdered, before: '1. ', after: '' },
]

// S25: Write and Preview tabs, a small toolbar, and the same reader for both.
// Nothing here turns the text into HTML.
export function MarkdownEditor({
  value,
  onChange,
  id = 'markdown',
  label = 'Your message',
  minHeight = '12rem',
}: {
  value: string
  onChange: (next: string) => void
  id?: string
  label?: string
  minHeight?: string
}) {
  const [tab, setTab] = useState<'write' | 'preview'>('write')
  const input = useRef<HTMLTextAreaElement>(null)

  function insert(before: string, after: string) {
    const area = input.current
    if (!area) return

    const start = area.selectionStart
    const end = area.selectionEnd
    const selected = value.slice(start, end)
    const next = `${value.slice(0, start)}${before}${selected}${after}${value.slice(end)}`

    onChange(next)

    window.requestAnimationFrame(() => {
      area.focus()
      area.setSelectionRange(start + before.length, start + before.length + selected.length)
    })
  }

  return (
    <div className="editor">
      <div className="row row--between" style={{ marginBottom: 'var(--space-2)' }}>
        <div className="editor__tabs" role="tablist" aria-label="Write or preview">
          <button type="button" role="tab" aria-selected={tab === 'write'} className="editor__tab" onClick={() => setTab('write')}>
            Write
          </button>
          <button type="button" role="tab" aria-selected={tab === 'preview'} className="editor__tab" onClick={() => setTab('preview')}>
            Preview
          </button>
        </div>
        <span className="hint">Markdown, text only. No pictures or files.</span>
      </div>

      {tab === 'write' ? (
        <>
          <div className="editor__toolbar" role="toolbar" aria-label="Formatting">
            {TOOLS.map((tool) => {
              const Icon = tool.icon
              return (
                <button
                  key={tool.label}
                  type="button"
                  className="icon-button"
                  title={tool.label}
                  aria-label={tool.label}
                  onClick={() => insert(tool.before, tool.after)}
                >
                  <Icon size={16} aria-hidden="true" />
                </button>
              )
            })}
          </div>
          <label className="visually-hidden" htmlFor={id}>{label}</label>
          <textarea
            id={id}
            ref={input}
            className="textarea"
            value={value}
            onChange={(event) => onChange(event.target.value)}
            style={{ minHeight }}
            maxLength={10_000}
          />
          <div className="row row--between">
            <span className="hint">{value.length.toLocaleString('en-GB')} / 10,000 characters</span>
          </div>
        </>
      ) : (
        <div className="card prose" style={{ minHeight }} aria-live="polite">
          {value.trim() ? renderMarkdown(value) : <p className="muted">Nothing to preview yet.</p>}
        </div>
      )}
    </div>
  )
}
