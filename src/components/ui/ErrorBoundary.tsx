import { Component, type ErrorInfo, type ReactNode } from 'react'
import { Button } from '@heroui/react'
import { Logo } from './Logo'

interface ErrorBoundaryProps {
  children: ReactNode
}

interface ErrorBoundaryState {
  error: Error | null
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Unhandled render error', error, info)
  }

  private handleReset = () => {
    this.setState({ error: null })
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
            <p className="text-sm font-semibold tracking-widest text-accent">500</p>
            <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">Something went wrong</h1>
            <p className="text-sm text-muted">
              An unexpected error interrupted this page. You can try again, or head back to the home page.
            </p>
            <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
              <Button variant="primary" onPress={this.handleReload}>
                Go to home
              </Button>
              <Button variant="secondary" onPress={this.handleReset}>
                Try again
              </Button>
            </div>
          </div>
        </main>
      </div>
    )
  }
}
