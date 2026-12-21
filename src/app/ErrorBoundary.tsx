import { Component, type ReactNode } from 'react';
import { uk } from '@/i18n/uk';
import { buttonVariants } from '@/components/ui/button';

interface State {
  error: Error | null;
}

/** Error boundary на кожній сторінці: замість порожнього екрана — зрозуміле повідомлення. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error(error);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="space-y-4 p-5">
        <h1 className="text-2xl font-bold">{uk.errors.pageTitle}</h1>
        <p>{uk.errors.pageText}</p>
        <div className="flex flex-col gap-3">
          <button type="button" className={buttonVariants({ block: true })} onClick={() => this.setState({ error: null })}>
            {uk.errors.reload}
          </button>
          <a href="#/" className={buttonVariants({ variant: 'secondary', block: true })} onClick={() => this.setState({ error: null })}>
            {uk.errors.goHome}
          </a>
        </div>
      </div>
    );
  }
}
