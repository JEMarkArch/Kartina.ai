"use client";

import React from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

interface Props {
  children: React.ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error("ErrorBoundary caught:", error, errorInfo);
  }

  handleRetry = () => {
    this.setState({ hasError: false, error: null });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-[400px] flex-col items-center justify-center gap-6 p-8">
          <h1 className="text-2xl font-semibold">Something went wrong</h1>
          {process.env.NODE_ENV === "development" && this.state.error && (
            <p className="max-w-md rounded-md bg-destructive/10 p-4 text-sm text-destructive">
              {this.state.error.message}
            </p>
          )}
          <div className="flex gap-3">
            <Button onClick={this.handleRetry}>Try again</Button>
            <Link href="/">
              <Button variant="outline">Go to home</Button>
            </Link>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
