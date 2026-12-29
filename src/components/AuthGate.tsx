import { useState } from 'react';
import { BellRing, ShieldCheck, Smartphone, Wifi } from 'lucide-react';
import { signInWithGoogle } from '../lib/firebase';

export function AuthGate() {
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSignIn = async () => {
    setSigningIn(true);
    setError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to complete sign-in.';
      if (!msg.includes('popup-closed-by-user')) {
        setError('Sign-in could not be completed. Please allow popups and try again.');
      }
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="w-full max-w-6xl mx-auto px-6 py-5 flex items-center justify-between gap-8 border-b border-slate-200">
        <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 font-display">
          BandMeter
        </span>
        <span className="text-xs text-slate-500 hidden sm:inline">
          Mobile &amp; Wi-Fi Bandwidth Ledger
        </span>
        <button
          type="button"
          onClick={handleSignIn}
          disabled={signingIn}
          className="px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {signingIn ? 'Signing in...' : 'Sign In'}
        </button>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-6 py-12 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
        <div className="lg:col-span-6 space-y-6">
          <p className="text-xs font-medium text-blue-700 tracking-wide">
            Separate Mobile &amp; Wi-Fi Monitoring
          </p>
          <h1
            className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 leading-tight"
            style={{ textWrap: 'balance' }}
          >
            Track cellular and Wi-Fi data independently before overages happen.
          </h1>
          <p className="text-base text-slate-600 leading-relaxed max-w-xl">
            BandMeter separates your mobile carrier allowance from your home or office Wi-Fi
            broadband cap, projects your month-end pace, and fires custom threshold alerts before
            you hit your limit.
          </p>

          <div className="pt-2 space-y-3">
            <button
              type="button"
              onClick={handleSignIn}
              disabled={signingIn}
              className="inline-flex items-center justify-center gap-3 px-5 py-3 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors cursor-pointer"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M21.35 11.1h-9.18v2.98h5.27c-.23 1.48-1.71 4.35-5.27 4.35-3.17 0-5.76-2.62-5.76-5.85s2.59-5.85 5.76-5.85c1.81 0 3.02.77 3.71 1.43l2.53-2.44C16.79 4.2 14.69 3.3 12.17 3.3 7.1 3.3 3 7.4 3 12.5s4.1 9.2 9.17 9.2c5.29 0 8.81-3.72 8.81-8.97 0-.6-.06-1.06-.15-1.63z"
                />
              </svg>
              {signingIn ? 'Connecting to Google...' : 'Continue with Google'}
            </button>
            {error && <p className="text-sm text-red-600">{error}</p>}
            <p className="text-xs text-slate-500 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              Your usage history and monthly limits sync privately to your account.
            </p>
          </div>
        </div>

        <div className="lg:col-span-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Monthly Allowance Preview</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Independent caps, billing cycles, and alert thresholds
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-500">Dual Channel</span>
            </div>

            <div className="space-y-5">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Smartphone className="w-4 h-4 text-blue-600" />
                    <span className="text-sm font-medium text-slate-900">Mobile Internet</span>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-amber-700 font-medium">
                    Warning · 80% used
                  </span>
                </div>
                <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden">
                  <div className="h-full bg-blue-600 rounded-full" style={{ width: '80%' }} />
                </div>
                <div className="flex items-center justify-between text-xs text-slate-500 font-mono tabular-nums">
                  <span>16.00 GB used</span>
                  <span>20.00 GB monthly limit</span>
                </div>
              </div>

              <div className="border-t border-slate-100 pt-5 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Wifi className="w-4 h-4 text-teal-600" />
                    <span className="text-sm font-medium text-slate-900">Wi-Fi Internet</span>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-emerald-700 font-medium">
                    Within Limit · 55% used
                  </span>
                </div>
                <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden">
                  <div className="h-full bg-teal-600 rounded-full" style={{ width: '55%' }} />
                </div>
                <div className="flex items-center justify-between text-xs text-slate-500 font-mono tabular-nums">
                  <span>275.0 GB used</span>
                  <span>500.0 GB monthly limit</span>
                </div>
              </div>
            </div>

            <div className="border-t border-slate-100 pt-4 flex items-start gap-3">
              <BellRing className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
              <div className="text-xs text-slate-600 leading-relaxed">
                <span className="font-semibold text-slate-900">Automated Threshold Alerts:</span>{' '}
                Receive immediate warnings at your chosen percentage marks (e.g. 75%, 90%, and 100%
                cap) separately for Mobile and Wi-Fi.
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
