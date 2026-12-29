import React from 'react';
import { AlertCircle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode; scope?: string }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected interface error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error(`[ErrorBoundary:${this.props.scope || 'app'}]`, error, info.componentStack);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div
        role="alert"
        className="rounded-2xl border border-[var(--sos)]/40 bg-[var(--card)] p-6 sm:p-8 max-w-xl mx-auto my-8 space-y-4"
      >
        <div className="flex items-start gap-3">
          <AlertCircle className="w-6 h-6 text-[var(--sos)] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h2 className="font-display font-bold text-lg text-[var(--ink)]">
              This view hit an unexpected error
            </h2>
            <p className="text-sm text-[var(--muted)]">{this.state.message}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, message: '' })}
            className="gs-btn-primary h-10 px-4 rounded-xl text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Try again</span>
          </button>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="h-10 px-4 rounded-xl border border-[var(--border-strong)] text-sm font-semibold cursor-pointer hover:bg-[var(--card-subtle)]"
          >
            Reload page
          </button>
        </div>
      </div>
    );
  }
}
