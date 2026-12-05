import { Component, type ReactNode } from 'react'
import { Button } from './ui'

export class ErrorBoundary extends Component<{ label: string; className?: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: Error) {
    console.error('[ERROR_BOUNDARY]', this.props.label, error)
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <section
        role="alert"
        className={`pointer-events-auto grid justify-items-center gap-3 rounded-card bg-cream p-4 text-center shadow-card ring-1 ring-line ${this.props.className ?? ''}`}
      >
        <p className="font-bold">{this.props.label} could not load.</p>
        <Button size="sm" onClick={() => window.location.reload()}>
          Reload
        </Button>
      </section>
    )
  }
}
