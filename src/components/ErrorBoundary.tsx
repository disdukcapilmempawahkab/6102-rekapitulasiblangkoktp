import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  isPermissionError: boolean;
}

export class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
      isPermissionError: false,
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const raw = error?.message || 'Terjadi kesalahan pada aplikasi.';
    let parsedMessage = raw;
    let isPermissionError = false;

    try {
      const info = JSON.parse(raw) as {
        error?: string;
        operationType?: string;
        path?: string | null;
      };
      if (info && info.error) {
        isPermissionError =
          info.error.toLowerCase().includes('permission') ||
          info.error.toLowerCase().includes('insufficient');
        parsedMessage = isPermissionError
          ? `Akses ditolak oleh aturan keamanan database (${info.operationType || 'read'} pada ${info.path || 'data'}). Pastikan Anda masuk menggunakan akun Google yang terdaftar.`
          : `Gangguan sinkronisasi database (${info.operationType || 'operasi'}): ${info.error}`;
      }
    } catch {
      // Plain non-JSON runtime error
    }

    return {
      hasError: true,
      errorMessage: parsedMessage,
      isPermissionError,
    };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    console.error('ErrorBoundary caught error:', error, errorInfo);
  }

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4 shadow-sm">
            <div className="flex items-start gap-3">
              <div className="p-2.5 bg-red-50 text-red-700 rounded-lg shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-base font-semibold text-slate-900">
                  {this.state.isPermissionError
                    ? 'Akses Database Dibatasi'
                    : 'Terjadi Gangguan Sistem'}
                </h1>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  {this.state.errorMessage}
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Muat Ulang Halaman</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
