import {
  CheckCircle2,
  Navigation,
  PlayCircle,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { DEMO_SCENARIOS } from '../services/demoScenarios';
import type { DemoScenarioId } from '../types/campus';

interface DemoScenariosBarProps {
  activeScenario: DemoScenarioId | null;
  onSelectScenario: (id: DemoScenarioId) => void;
  onStartInnovationDemo: () => void;
  onStartRestroomDemo: () => void;
}

export function DemoScenariosBar({
  activeScenario,
  onSelectScenario,
  onStartInnovationDemo,
  onStartRestroomDemo,
}: DemoScenariosBarProps) {
  const getIcon = (id: DemoScenarioId) => {
    if (id === 'normal') return CheckCircle2;
    if (id === 'east-lift-closed') return ShieldAlert;
    return XCircle;
  };

  return (
    <section
      data-tour="campus-impact"
      aria-label="Interactive Judge Demos"
      className="rounded-2xl border border-[#22345E]/85 bg-[#0A1226]/82 p-4 shadow-[0_12px_36px_rgba(2,6,23,0.6)] backdrop-blur-xl"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <PlayCircle className="h-4 w-4 text-cyan-300" aria-hidden="true" />
          <h2 className="font-display text-sm font-bold text-white">
            Interactive Demo Scenarios
          </h2>
          <span className="rounded-full border border-[#22345E] bg-[#060B18] px-2 py-0.5 font-mono text-[10px] font-semibold text-cyan-200">
            Live graph
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onStartInnovationDemo}
            className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 px-3 py-1.5 text-[11px] font-bold text-white shadow-[0_0_16px_rgba(34,211,238,0.25)] transition hover:from-cyan-400 hover:to-blue-500"
          >
            <Navigation className="h-3 w-3" aria-hidden="true" />
            Demo: Innovation Lab (Live + Lift Closure)
          </button>
          <button
            type="button"
            onClick={onStartRestroomDemo}
            className="inline-flex items-center gap-1.5 rounded-full border border-violet-400/40 bg-violet-500/15 px-3 py-1.5 text-[11px] font-bold text-violet-200 transition hover:bg-violet-500/25"
          >
            Demo: Accessible Restroom
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        {DEMO_SCENARIOS.map((scenario) => {
          const Icon = getIcon(scenario.id);
          const isActive = activeScenario === scenario.id;

          const activeClasses =
            scenario.id === 'normal'
              ? 'border-cyan-400/65 bg-cyan-950/40 shadow-[0_0_18px_rgba(34,211,238,0.14)]'
              : scenario.id === 'east-lift-closed'
                ? 'border-amber-400/65 bg-amber-950/40'
                : 'border-red-400/65 bg-red-950/45';

          const iconClasses =
            scenario.id === 'normal'
              ? 'text-cyan-300'
              : scenario.id === 'east-lift-closed'
                ? 'text-amber-400'
                : 'text-red-400';

          return (
            <button
              key={scenario.id}
              type="button"
              onClick={() => onSelectScenario(scenario.id)}
              aria-pressed={isActive}
              className={`flex flex-col items-start rounded-xl border p-3 text-left transition ${
                isActive
                  ? activeClasses
                  : 'border-[#22345E] bg-[#0D1730]/80 hover:border-cyan-400/40'
              }`}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="flex items-center gap-1.5">
                  <Icon className={`h-4 w-4 shrink-0 ${iconClasses}`} aria-hidden="true" />
                  <span className="font-display text-xs font-bold text-white">
                    {scenario.title}
                  </span>
                </span>
                {isActive && (
                  <span className="rounded-full bg-white/15 px-2 py-0.5 font-mono text-[9px] font-bold text-white ring-1 ring-white/25">
                    ACTIVE
                  </span>
                )}
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-[#9BB0D4]">
                {scenario.description}
              </p>
            </button>
          );
        })}
      </div>
    </section>
  );
}
