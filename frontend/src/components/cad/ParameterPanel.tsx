import { useState, useEffect } from 'react';
import type { ParameterSchema } from '@/types';

interface ParameterPanelProps {
  parameters: Record<string, ParameterSchema>;
  values: Record<string, number | string | boolean>;
  onChange: (name: string, value: number | string | boolean) => void;
}

/**
 * Spec-sheet grammar: one grouped card, hairline-divided rows, quiet tabular
 * values, white sliders. Descriptions and min/max live in tooltips instead of
 * permanent text.
 */
export function ParameterPanel({ parameters, values, onChange }: ParameterPanelProps) {
  const paramEntries = Object.entries(parameters);
  if (paramEntries.length === 0) return null;

  return (
    <div className="overflow-hidden">
      <div className="divide-y divide-white/[0.07]">
        {paramEntries.map(([name, schema]) => {
          const val = values[name] ?? schema.default;
          const displayName = name.replace(/_/g, ' ');

          if (schema.type === 'bool') {
            return (
              <div key={name} className="flex items-center justify-between gap-3 px-2.5 py-2.5">
                <BoolLabel displayName={displayName} description={schema.description} />
                <button
                  onClick={() => onChange(name, !val)}
                  className={`group relative h-[22px] w-[38px] shrink-0 rounded-full transition-colors duration-200 outline-none ${
                    val ? 'bg-[#30D158]' : 'bg-white/[0.10]'
                  }`}
                >
                  <div
                    className={`absolute left-0.5 top-0.5 size-[18px] rounded-full bg-white shadow-[0_1px_3px_rgb(0_0_0/0.3)] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-active:scale-x-110 ${
                      val ? 'translate-x-4' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            );
          }

          if (schema.type === 'enum' && schema.options && schema.options.length > 0) {
            return (
              <div key={name} className="flex items-center justify-between gap-3 px-2.5 py-2.5">
                <BoolLabel displayName={displayName} description={schema.description} />
                <div className="relative shrink-0">
                  <select
                    value={String(val)}
                    onChange={(e) => onChange(name, e.target.value)}
                    className="h-8 cursor-pointer appearance-none rounded-[8px] bg-white/[0.07] pl-2.5 pr-7 text-[12px] text-white outline-none transition-colors duration-150 hover:bg-white/[0.10] focus:bg-white/[0.10]"
                  >
                    {schema.options.map((opt) => (
                      <option key={opt} value={opt} className="bg-[#262628] text-white">
                        {opt}
                      </option>
                    ))}
                  </select>
                  <div className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-white/40">
                    <svg className="h-3 w-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
                    </svg>
                  </div>
                </div>
              </div>
            );
          }

          if (schema.type === 'string' || schema.type === 'color') {
            return (
              <div key={name} className="flex items-center justify-between gap-3 px-2.5 py-2.5">
                <BoolLabel displayName={displayName} description={schema.description} />
                {schema.type === 'color' ? (
                  <div className="flex shrink-0 items-center gap-2">
                    <div className="relative h-5 w-5 shrink-0 cursor-pointer overflow-hidden rounded-[5px] ring-1 ring-white/15 transition-transform duration-150 hover:scale-105 active:scale-95">
                      <input
                        type="color"
                        value={String(val)}
                        onChange={(e) => onChange(name, e.target.value)}
                        className="absolute inset-0 h-full w-full cursor-pointer scale-150 opacity-0"
                      />
                      <div className="h-full w-full" style={{ backgroundColor: String(val) }} />
                    </div>
                    <input
                      type="text"
                      value={String(val)}
                      onChange={(e) => onChange(name, e.target.value)}
                      className="h-8 w-24 rounded-[8px] bg-white/[0.07] px-2 font-mono text-[11px] text-white outline-none transition-colors hover:bg-white/[0.10] focus:bg-white/[0.10]"
                    />
                  </div>
                ) : (
                  <input
                    type="text"
                    value={String(val)}
                    onChange={(e) => onChange(name, e.target.value)}
                    className="h-8 w-36 shrink-0 rounded-[8px] bg-white/[0.07] px-2.5 text-right text-[12px] text-white outline-none transition-colors hover:bg-white/[0.10] focus:bg-white/[0.10]"
                  />
                )}
              </div>
            );
          }

          // int / float — white slider row
          const min = schema.min ?? 0;
          const max = schema.max ?? 100;
          const step = schema.step ?? 1;
          const isFloat = schema.type === 'float';
          const numericVal = typeof val === 'number' ? val : Number(val) || min;
          const pct = ((numericVal - min) / (max - min)) * 100;

          return (
            <SliderParam
              key={name}
              name={name}
              displayName={displayName}
              value={numericVal}
              min={min}
              max={max}
              step={step}
              isFloat={isFloat}
              pct={pct}
              description={schema.description}
              onChange={onChange}
            />
          );
        })}
      </div>
    </div>
  );
}

function BoolLabel({ displayName, description }: { displayName: string; description?: string }) {
  return (
    <span
      className="min-w-0 truncate text-[13px] leading-[18px] text-white/85"
      title={description}
    >
      <span className="capitalize">{displayName}</span>
    </span>
  );
}

function SliderParam({
  name, displayName, value, min, max, step, isFloat, pct, description, onChange,
}: {
  name: string;
  displayName: string;
  value: number;
  min: number;
  max: number;
  step: number;
  isFloat: boolean;
  pct: number;
  description?: string;
  onChange: (name: string, value: number | string | boolean) => void;
}) {
  const [inputValue, setInputValue] = useState('');
  const [isEditing, setIsEditing] = useState(false);

  useEffect(() => {
    if (!isEditing) {
      setInputValue(isFloat ? value.toFixed(1) : String(value));
    }
  }, [value, isFloat, isEditing]);

  const commitValue = () => {
    const parsed = parseFloat(inputValue);
    if (!isNaN(parsed)) {
      const clamped = Math.min(max, Math.max(min, parsed));
      const rounded = isFloat ? Math.round(clamped / step) * step : Math.round(clamped);
      onChange(name, rounded);
    }
    setIsEditing(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      commitValue();
    } else if (e.key === 'Escape') {
      setInputValue(isFloat ? value.toFixed(1) : String(value));
      setIsEditing(false);
    }
  };

  return (
    <div className="group/param px-2.5 py-2.5" title={description ? `${description} (range ${min}–${max})` : `Range ${min}–${max}`}>
      <div className="flex items-center justify-between gap-3">
        <span className="min-w-0 truncate text-[13px] leading-[18px] text-white/85">
          <span className="capitalize">{displayName}</span>
        </span>
        <input
          type="text"
          value={isEditing ? inputValue : (isFloat ? value.toFixed(1) : String(value))}
          onChange={(e) => {
            setInputValue(e.target.value);
            setIsEditing(true);
          }}
          onFocus={() => {
            setIsEditing(true);
            setInputValue(isFloat ? value.toFixed(1) : String(value));
          }}
          onBlur={commitValue}
          onKeyDown={handleKeyDown}
          className="w-16 shrink-0 rounded-md bg-transparent px-1 py-0.5 text-right font-mono text-[12px] tabular-nums text-white/45 outline-none transition-colors duration-150 hover:text-white focus:bg-white/[0.08] focus:text-white"
        />
      </div>

      <div className="relative mt-2.5 flex h-4 items-center">
        <div className="absolute inset-0 flex items-center">
          <div className="h-[3px] w-full rounded-full bg-white/[0.10]">
            <div
              className="h-full rounded-full bg-key transition-all duration-100"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(name, parseFloat(e.target.value))}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
        <div
          className="pointer-events-none absolute h-3 w-3 rounded-full bg-key shadow-[0_1px_3px_rgba(0,0,0,0.5)] transition-transform duration-150 group-hover/param:scale-110"
          style={{ left: `calc(${pct}% - 6px)` }}
        />
      </div>
    </div>
  );
}
