import { Component, type ReactNode } from 'react';
import { storage } from '../lib/storage';

// Set when the whole app failed, so a form that caused it isn't opened again at the start
export const SKIP_DRAFT = 'skip-draft';

// Keeps a display error from blanking the app. `inline` covers one screen, so the
// tabs and other screens keep working.
export class ErrorBoundary extends Component<{ children: ReactNode; inline?: boolean }, { failed: boolean }> {
  declare props: { children: ReactNode; inline?: boolean };
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error) {
    console.error('Display error:', error.name);
    if (!this.props.inline) storage.set(SKIP_DRAFT, true);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className={`flex flex-col items-center justify-center gap-4 p-6 text-center ${this.props.inline ? 'py-20' : 'min-h-dvh'}`}>
        <h1 className="text-xl font-bold">Something went wrong on this screen</h1>
        <p className="max-w-xs text-soft">Your tasks are saved. Reloading usually fixes this.</p>
        <button className="btn-main" onClick={() => window.location.reload()}>Reload</button>
      </div>
    );
  }
}
