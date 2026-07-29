import React, { Component, ErrorInfo, ReactNode } from 'react';

interface Props {
    children: ReactNode;
}

interface State {
    hasError: boolean;
    error: Error | null;
}

class ErrorBoundary extends Component<Props, State> {
    constructor(props: Props) {
        super(props);
        this.state = { hasError: false, error: null };
    }

    static getDerivedStateFromError(error: Error): State {
        return { hasError: true, error };
    }

    componentDidCatch(error: Error, errorInfo: ErrorInfo) {
        console.error("Uncaught error:", error, errorInfo);
    }

    render() {
        if (this.state.hasError) {
            return (
                <div className="p-8 bg-red-900 text-white h-screen flex flex-col items-center justify-center">
                    <h1 className="text-4xl font-bold mb-4 font-serif">A Critical Failure Occurred</h1>
                    <div className="bg-black/50 p-6 rounded border border-red-500 max-w-2xl w-full overflow-auto">
                        <p className="text-red-300 mb-2 font-mono">Error Log:</p>
                        <pre className="text-sm font-mono whitespace-pre-wrap">
                            {this.state.error?.toString()}
                        </pre>
                    </div>
                    <button
                        onClick={() => window.location.reload()}
                        className="mt-8 px-6 py-3 bg-red-700 hover:bg-red-600 text-white rounded border border-red-400 transition-colors font-serif"
                    >
                        Attempt Resurrection (Reload)
                    </button>
                </div>
            );
        }

        return this.props.children;
    }
}

export default ErrorBoundary;
