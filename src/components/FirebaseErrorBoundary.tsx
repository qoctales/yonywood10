import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface FirebaseErrorBoundaryProps {
  children: React.ReactNode;
}

interface FirebaseErrorBoundaryState {
  hasError: boolean;
  message: string | null;
}

export class FirebaseErrorBoundary extends React.Component<
  FirebaseErrorBoundaryProps,
  FirebaseErrorBoundaryState
> {
  declare readonly props: Readonly<FirebaseErrorBoundaryProps>;
  declare state: FirebaseErrorBoundaryState;
  declare setState: (
    nextState:
      | FirebaseErrorBoundaryState
      | ((prevState: Readonly<FirebaseErrorBoundaryState>) => FirebaseErrorBoundaryState)
  ) => void;

  constructor(props: FirebaseErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: null };
  }

  static getDerivedStateFromError(error: Error): FirebaseErrorBoundaryState {
    let friendly = 'Une erreur inattendue est survenue.';
    try {
      const parsed = JSON.parse(error.message);
      if (parsed && typeof parsed.error === 'string') {
        if (parsed.error.includes('Quota exceeded')) {
          friendly =
            'Le quota journalier gratuit de la base de données est temporairement atteint. Il sera réinitialisé demain.';
        } else if (parsed.error.toLowerCase().includes('permission')) {
          friendly =
            'Accès refusé par les règles de sécurité. Vérifiez que vous êtes bien connecté avec le bon compte.';
        } else {
          friendly = parsed.error;
        }
      }
    } catch {
      if (error?.message) {
        friendly = error.message;
      }
    }
    return { hasError: true, message: friendly };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('ErrorBoundary caught error:', error, info);
  }

  handleReset = () => {
    this.setState({ hasError: false, message: null });
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen w-full flex items-center justify-center bg-[#FAFAF9] text-[#1C1917] p-6">
          <div className="max-w-md w-full rounded-3xl bg-white border border-stone-200 shadow-xl p-6 text-center space-y-4">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-[#A2482B]/10 text-[#A2482B] flex items-center justify-center">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h2 className="font-editorial text-lg font-bold text-[#1C1917]">
              Interruption de service
            </h2>
            <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={this.handleReset}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#A2482B] hover:bg-[#8A3B22] text-white text-xs font-bold shadow-md transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Recharger l&apos;application</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
