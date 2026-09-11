import React, { useState, useEffect } from 'react';
import { runAutomatedTests, TestCaseResult } from '../game/tests';
import { CheckCircle2, XCircle, RefreshCw, X, ShieldCheck } from 'lucide-react';

interface TestRunnerModalProps {
  onClose: () => void;
}

export const TestRunnerModal: React.FC<TestRunnerModalProps> = ({ onClose }) => {
  const [results, setResults] = useState<TestCaseResult[]>([]);
  const [running, setRunning] = useState(false);

  const executeTests = () => {
    setRunning(true);
    setTimeout(() => {
      const res = runAutomatedTests();
      setResults(res);
      setRunning(false);
    }, 150);
  };

  useEffect(() => {
    executeTests();
  }, []);

  const total = results.length;
  const passed = results.filter((r) => r.passed).length;
  const failed = total - passed;

  // Group results by category
  const categories = Array.from(new Set(results.map((r) => r.category)));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-sm overflow-y-auto">
      <div className="w-full max-w-2xl bg-[#0D1411]/98 border border-[#23332A] rounded-3xl p-5 sm:p-7 text-[#FAFBFB] shadow-2xl shadow-black/90 ring-1 ring-[#D4AF37]/20 my-auto max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#1D2A23] pb-3 mb-4 flex-shrink-0">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#D4AF37]" />
            <div>
              <h3 className="text-lg font-display font-black tracking-tight text-[#FAFBFB]">
                Authoritative Validation Test Suite
              </h3>
              <p className="text-xs text-[#8FA399]">
                Automated tests verifying RUMMY, SECONDS, DUPLICATE SETS &amp; Scoring Engine
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 text-[#8FA399] hover:text-[#FAFBFB] rounded-lg transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Status Metrics Banner */}
        <div className="grid grid-cols-3 gap-2 p-3 bg-[#080D0B] border border-[#1C2822] rounded-xl mb-4 text-center flex-shrink-0">
          <div>
            <span className="text-[10px] text-[#7A8A82] uppercase font-bold">Total Tests</span>
            <p className="text-base font-black text-[#FAFBFB]">{total}</p>
          </div>
          <div>
            <span className="text-[10px] text-[#7A8A82] uppercase font-bold">Passed</span>
            <p className="text-base font-black text-[#52B788]">{passed}</p>
          </div>
          <div>
            <span className="text-[10px] text-[#7A8A82] uppercase font-bold">Failed</span>
            <p className="text-base font-black text-[#E05252]">{failed}</p>
          </div>
        </div>

        {/* Test Cases List */}
        <div className="flex-1 overflow-y-auto space-y-4 pr-1 scrollbar-thin">
          {categories.map((cat) => {
            const catResults = results.filter((r) => r.category === cat);
            return (
              <div key={cat} className="space-y-1.5">
                <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-[#D4AF37] px-1">
                  {cat} ({catResults.length})
                </h4>
                <div className="space-y-1">
                  {catResults.map((test, i) => (
                    <div
                      key={i}
                      className="p-2.5 bg-[#080D0B] border border-[#1A2620] rounded-xl flex items-center justify-between text-xs"
                    >
                      <div className="flex items-center gap-2">
                        {test.passed ? (
                          <CheckCircle2 className="w-4 h-4 text-[#52B788] flex-shrink-0" />
                        ) : (
                          <XCircle className="w-4 h-4 text-[#E05252] flex-shrink-0" />
                        )}
                        <span className="text-[#DCE2DF] font-medium">{test.name}</span>
                      </div>
                      <span
                        className={`text-[10px] font-black px-1.5 py-0.2 rounded uppercase ${
                          test.passed
                            ? 'bg-[#143325]/60 text-[#52B788] border border-[#2D6A4F]/60'
                            : 'bg-[#3B1516]/60 text-[#E05252] border border-[#661E20]/60'
                        }`}
                      >
                        {test.message}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer Actions */}
        <div className="pt-4 border-t border-[#1D2A23] flex items-center justify-between flex-shrink-0">
          <button
            onClick={executeTests}
            disabled={running}
            className="px-3 py-1.5 bg-[#141F1A] hover:bg-[#1E2B25] text-[#DCE2DF] border border-[#23332B] text-xs font-semibold rounded-lg transition flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#D4AF37] ${running ? 'animate-spin' : ''}`} />
            <span>Re-run All Tests</span>
          </button>

          <button
            onClick={onClose}
            className="px-5 py-2 bg-[#D4AF37] hover:bg-[#E5C158] text-[#0A0F0D] font-black text-xs rounded-xl shadow-lg shadow-[#D4AF37]/20 transition cursor-pointer font-display tracking-wider"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
