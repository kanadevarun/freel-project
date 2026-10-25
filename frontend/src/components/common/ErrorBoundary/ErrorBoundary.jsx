import React from 'react';
import './ErrorBoundary.css';

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true };
  }

  componentDidCatch(error, errorInfo) {
    this.setState({
      error: error,
      errorInfo: errorInfo
    });
    console.error("ErrorBoundary caught an error", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="error-boundary">
          <div className="error-boundary-content">
            <span className="error-icon">⚠️</span>
            <h2>Something went wrong.</h2>
            <p>We're sorry, but there was an unexpected error. Please try refreshing the page.</p>
            <button 
              className="btn-primary"
              onClick={() => window.location.reload()}
            >
              Refresh Page
            </button>
            {this.state.error && (
              <details open style={{ whiteSpace: 'pre-wrap', marginTop: '24px', textAlign: 'left', background: 'rgba(0,0,0,0.05)', padding: '16px', borderRadius: '8px', color: '#b91c1c' }}>
                <summary style={{ fontWeight: 'bold', cursor: 'pointer' }}>Error Details: {this.state.error.toString()}</summary>
                <div style={{ marginTop: '8px', fontSize: '12px' }}>
                  {this.state.errorInfo && this.state.errorInfo.componentStack}
                </div>
              </details>
            )}
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
