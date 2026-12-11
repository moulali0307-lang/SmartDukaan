import { Component } from "react";
import type { ReactNode, ErrorInfo } from "react";
import "./AppErrorBoundary.css";

interface Props {
  children: ReactNode;
}

interface State {
  failed: boolean;
  reference: string;
}

export default class AppErrorBoundary
  extends Component<Props, State> {

  state: State = {
    failed: false,
    reference: ""
  };

  static getDerivedStateFromError(): State {
    return {
      failed: true,
      reference: "SD-" + Date.now().toString(36).toUpperCase()
    };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    console.error(
      "Mana Business rendering error:",
      this.state.reference
    );
  }

  retry = () => {
    this.setState({
      failed: false,
      reference: ""
    });
  };

  reload = () => {
    window.location.reload();
  };

  render() {
    if (!this.state.failed) {
      return this.props.children;
    }

    return (
      <main className="sd-recovery-screen">
        <section
          className="sd-recovery-card"
          role="alert"
        >
          <div className="sd-recovery-logo">SD</div>

          <span className="sd-recovery-brand">
            MANA BUSINESS
          </span>

          <h1>Something went wrong</h1>

          <p>
            An unexpected application error occurred.
            You can retry or reload the application.
          </p>

          <div className="sd-recovery-notice">
            If a sale or payment was in progress,
            check its status before submitting it again.
          </div>

          <div className="sd-recovery-actions">
            <button
              type="button"
              onClick={this.retry}
            >
              Try Again
            </button>

            <button
              type="button"
              onClick={this.reload}
            >
              Reload Application
            </button>
          </div>

          <small>
            Error reference: {this.state.reference}
          </small>
        </section>
      </main>
    );
  }
}