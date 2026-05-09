import { Component, type ReactNode } from 'react'
import { AlertTriangle, RefreshCw } from 'lucide-react'

interface Props {
  children: ReactNode
  label?: string
}

interface State {
  error: Error | null
}

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  handleReset = () => {
    this.setState({ error: null })
  }

  render() {
    if (this.state.error) {
      return (
        <div className="h-full flex items-center justify-center bg-[var(--bg-primary)] p-8">
          <div className="text-center space-y-4 max-w-md">
            <AlertTriangle className="w-10 h-10 mx-auto text-[var(--danger)]" />
            <h2 className="text-base font-medium text-[var(--text-primary)]">
              {this.props.label || 'Something went wrong'}
            </h2>
            <p className="text-xs text-[var(--text-muted)] font-mono break-all bg-[var(--bg-secondary)] p-3 rounded-xl border border-[var(--border)]">
              {this.state.error.message}
            </p>
            <button
              onClick={this.handleReset}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[var(--accent)] text-white rounded-lg text-sm hover:bg-[var(--accent-hover)] transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Reload view
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}
