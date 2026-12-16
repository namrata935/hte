import { Component, type ErrorInfo, type ReactNode } from 'react'
import { TriangleAlert } from 'lucide-react'
import { Button, EmptyState } from '@/components/ui/primitives'

interface State {
  error: Error | null
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null }
  static getDerivedStateFromError(error: Error): State {
    return { error }
  }
  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(error, info.componentStack)
  }
  render(): ReactNode {
    if (!this.state.error) return this.props.children
    return (
      <div className="surface mx-auto mt-16 max-w-md p-6 text-center">
        <EmptyState
          icon={TriangleAlert}
          title="Something went wrong on this screen"
          hint={this.state.error.message}
        />
        <Button variant="primary" onClick={() => this.setState({ error: null })}>
          Try again
        </Button>
      </div>
    )
  }
}
