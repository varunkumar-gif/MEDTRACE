import React, { useMemo, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, TrendingUp } from 'lucide-react';
import { MedicalFact } from '../../lib/types';
import { formatDate } from '../../lib/utils';

interface TrendChartProps {
  facts: MedicalFact[];
}

export const TrendChart: React.FC<TrendChartProps> = ({ facts }) => {
  // Feature 2: Group strictly by (normalized_key, unit) so incompatible/missing units never mix
  const seriesMap = useMemo(() => {
    const unitsPerKey = new Map<string, Set<string>>();
    const map = new Map<
      string,
      {
        label: string;
        unit: string;
        warning: string | null;
        refRange: string | null;
        points: Array<{ date: string; value: number; doc: string; page: number; ref: string | null }>;
      }
    >();

    const numeric = facts.filter(
      (f) => typeof f.numeric_value === 'number' && !Number.isNaN(f.numeric_value)
    );

    numeric.forEach((f) => {
      const unitClean = (f.unit || '').trim();
      const unitNorm = unitClean.toLowerCase() || 'unspecified';
      if (!unitsPerKey.has(f.normalized_key)) unitsPerKey.set(f.normalized_key, new Set());
      unitsPerKey.get(f.normalized_key)!.add(unitNorm);

      const gkey = `${f.normalized_key}::${unitNorm}`;
      const existing = map.get(gkey) || {
        label: unitClean ? `${f.metric_name} (${unitClean})` : `${f.metric_name} (no unit)`,
        unit: unitClean,
        warning: null,
        refRange: f.reference_range_text || null,
        points: [],
      };
      existing.points.push({
        date: f.observed_date || f.created_at.slice(0, 10),
        value: f.numeric_value as number,
        doc: f.document_title || 'Report',
        page: f.source_page,
        ref: f.reference_range_text || null,
      });
      map.set(gkey, existing);
    });

    map.forEach((s, gkey) => {
      s.points.sort((a, b) => a.date.localeCompare(b.date));
      const baseKey = gkey.split('::')[0];
      const allUnits = unitsPerKey.get(baseKey);
      if (!s.unit) {
        s.warning = 'Unit is missing in source report(s); interpret cautiously.';
      } else if (allUnits && allUnits.size > 1) {
        s.warning = `Incompatible units detected (${Array.from(allUnits).join(', ')}). Plotted separately.`;
      }
    });

    return Array.from(map.entries()).sort((a, b) => b[1].points.length - a[1].points.length);
  }, [facts]);

  const [selectedKey, setSelectedKey] = useState<string>('');
  const activeEntry = seriesMap.find(([k]) => k === selectedKey) || seriesMap[0] || null;

  if (!activeEntry) {
    return (
      <div className="clinical-card flex h-full min-h-[260px] flex-col items-center justify-center p-6 text-center">
        <TrendingUp className="h-8 w-8 text-slate-300" />
        <p className="mt-2 text-sm font-medium text-slate-700">No numeric lab trends yet</p>
        <p className="mt-1 max-w-xs text-xs text-slate-500">
          Upload lab reports with numeric measurements to track compatible values over time.
        </p>
      </div>
    );
  }

  const [key, series] = activeEntry;

  return (
    <div className="clinical-card p-5 sm:p-6">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-base font-semibold text-[#0B1730]">
            Test Result Trend Analyzer
          </h3>
          <p className="text-xs text-slate-500">
            Exact compatible measurements only (no autonomous diagnosis)
            {series.refRange ? ` · Printed ref: ${series.refRange}` : ''}
          </p>
        </div>
        <select
          value={key}
          onChange={(e) => setSelectedKey(e.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-[#0B1730] focus:border-teal-500 focus:outline-none"
        >
          {seriesMap.map(([k, s]) => (
            <option key={k} value={k}>
              {s.label} ({s.points.length})
            </option>
          ))}
        </select>
      </div>

      {series.warning && (
        <div className="mb-3 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-[11px] text-amber-900">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
          {series.warning}
        </div>
      )}

      <div className="h-[240px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={series.points} margin={{ top: 10, right: 16, left: -8, bottom: 4 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
            <XAxis
              dataKey="date"
              tickFormatter={(v) => formatDate(v)}
              tick={{ fontSize: 11, fill: '#64748B' }}
              axisLine={{ stroke: '#E2E8F0' }}
              tickLine={false}
            />
            <YAxis
              tick={{ fontSize: 11, fill: '#64748B' }}
              axisLine={false}
              tickLine={false}
              domain={['auto', 'auto']}
            />
            <Tooltip
              contentStyle={{
                borderRadius: 12,
                border: '1px solid #E2E8F0',
                boxShadow: '0 8px 24px rgba(11,23,48,0.08)',
                fontSize: 12,
              }}
              labelFormatter={(v) => formatDate(String(v))}
              formatter={(value: any, _name: any, props: any) => [
                `${value} ${series.unit || '(no unit)'}`,
                `${props?.payload?.doc} (p. ${props?.payload?.page})`,
              ]}
            />
            <Line
              type="monotone"
              dataKey="value"
              stroke="#14B8A6"
              strokeWidth={2.75}
              dot={{ r: 5, fill: '#0B1730', stroke: '#14B8A6', strokeWidth: 2 }}
              activeDot={{ r: 7, fill: '#14B8A6', stroke: '#0B1730', strokeWidth: 2 }}
              animationDuration={600}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};
