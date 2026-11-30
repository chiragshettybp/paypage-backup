import { Component, type ErrorInfo, type ReactNode } from 'react'
import { Button } from '@heroui/react'
import { Logo } from './Logo'
import { captureError, flush } from '../../lib/observability'

interface ErrorBoundaryProps {
  children: ReactNode
}

interface ErrorBoundaryState {
  error: Error | null
  /** Support reference for the captured event, shown to the user. */
  supportRef: string | null
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null, supportRef: null }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error, supportRef: null }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Captured as a redacted, correlated event (never a bare console dump) and
    // the support reference is surfaced on screen so a buyer can quote it. The
    // React component stack is the one piece of context a generic error report
    // cannot recover, so it is attached (trimmed — it is long).
    const reference = captureError(error, {
      source: 'react',
      componentStack: info.componentStack?.slice(0, 2000),
    })
    void flush()
    this.setState({ supportRef: reference ?? null })
  }

  private handleReset = () => {
    this.setState({ error: null, supportRef: null })
  }

  private handleReload = () => {
    window.location.assign('/')
  }

  render() {
    if (!this.state.error) return this.props.children

    return (
      <div className="flex min-h-screen flex-col bg-background">
        <header className="flex h-16 items-center px-4 sm:px-6">
          <Logo />
        </header>
        <main className="flex flex-1 items-center justify-center px-4 pb-16 sm:px-6">
          <div className="mx-auto flex max-w-md flex-col items-center gap-4 text-center">
            <p className="text-xs font-semibold uppercase leading-4 tracking-widest text-muted">500</p>
            <h1 className="text-balance text-2xl font-bold leading-8 tracking-tight text-foreground sm:text-3xl sm:leading-9">Something went wrong</h1>
            <p className="max-w-md text-sm leading-5 text-muted">
              An unexpected error interrupted this page. You can try again, or head back to the home page.
            </p>
            <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
              <Button variant="primary" className="min-h-11" onPress={this.handleReload}>
                Go to home
              </Button>
              <Button variant="secondary" className="min-h-11" onPress={this.handleReset}>
                Try again
              </Button>
            </div>
            {this.state.supportRef ? (
              <p className="text-xs leading-5 text-muted">
                Reference <code className="font-mono">{this.state.supportRef}</code> — quote this to support so
                we can find the exact error.
              </p>
            ) : null}
          </div>
        </main>
      </div>
    )
  }
}
