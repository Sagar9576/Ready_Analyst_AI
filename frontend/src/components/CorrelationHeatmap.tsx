import React from 'react';

interface HeatmapProps {
  columns: string[];
  matrix: number[][];
}

function cellColor(val: number): string {
  if (val >= 0.7) return 'bg-blue-600 text-white';
  if (val >= 0.4) return 'bg-blue-200 text-blue-950';
  if (val <= -0.7) return 'bg-rose-600 text-white';
  if (val <= -0.4) return 'bg-rose-200 text-rose-950';
  return 'bg-slate-50 text-slate-700';
}

export const CorrelationHeatmap: React.FC<HeatmapProps> = ({ columns, matrix }) => {
  if (!columns || columns.length < 2) return null;

  return (
    <div className="card-surface p-5">
      <div className="mb-4">
        <h3 className="text-sm font-semibold text-slate-900">Correlation Heatmap</h3>
        <p className="text-xs text-slate-500 mt-0.5">Pearson correlation coefficients across numerical features (-1 to +1)</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr>
              <th className="p-2 text-left text-slate-500 font-medium">Feature</th>
              {columns.map((c) => (
                <th key={c} className="p-2 text-center text-slate-600 font-medium truncate max-w-[90px]">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {columns.map((rowCol, rIdx) => (
              <tr key={rowCol}>
                <td className="p-2 font-medium text-slate-700 whitespace-nowrap">{rowCol}</td>
                {matrix[rIdx]?.map((val, cIdx) => (
                  <td key={cIdx} className={`p-2 text-center font-mono rounded ${cellColor(val)} border border-white`}>
                    {val.toFixed(2)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
