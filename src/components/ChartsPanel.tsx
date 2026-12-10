import React, { useState } from 'react';
import { PRINT_STATUS_LIST } from '../types/ktp';
import { formatAngka, PeriodAnalytics } from '../utils/calculations';

interface ChartsPanelProps {
  analytics: PeriodAnalytics;
}

export const ChartsPanel: React.FC<ChartsPanelProps> = ({ analytics }) => {
  const [trendMode, setTrendMode] = useState<'mingguan' | 'harian' | 'bulanan'>('mingguan');
  const [hoveredTrendIdx, setHoveredTrendIdx] = useState<number | null>(null);
  const [hoveredOpKey, setHoveredOpKey] = useState<string | null>(null);

  const trendItems =
    trendMode === 'mingguan'
      ? analytics.weeklySummary.map((w) => ({
          id: w.weekKey,
          label: w.label.replace(/ 20\d{2}/g, ''),
          fullLabel: `Senin–Jumat: ${w.label}`,
          value: w.totalCetak,
          sub: `${w.jumlahLaporan} laporan`,
        }))
      : trendMode === 'harian'
      ? analytics.dailySeries.map((d) => ({
          id: d.tanggal,
          label: d.label,
          fullLabel: d.tanggal,
          value: d.totalCetak,
          sub: 'Harian',
        }))
      : analytics.monthlyTotals.map((m) => ({
          id: m.monthKey,
          label: m.monthLabel.slice(0, 8),
          fullLabel: m.monthLabel,
          value: m.totalCetak,
          sub: 'Bulanan',
        }));

  const maxTrend = Math.max(1, ...trendItems.map((i) => i.value));
  const maxOp = Math.max(1, ...analytics.operatorSummary.map((o) => o.totalCetak));

  const chartW = 620;
  const chartH = 220;
  const padLeft = 42;
  const padRight = 16;
  const padTop = 20;
  const padBottom = 38;
  const plotW = chartW - padLeft - padRight;
  const plotH = chartH - padTop - padBottom;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left 7 cols: Trend Chart (Mingguan Senin-Jumat / Harian / Bulanan) */}
      <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Grafik Tren Hasil Cetak Blangko
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Akumulasi keping tercetak berdasarkan periode yang dipilih
            </p>
          </div>
          <div
            className="inline-flex items-center p-1 bg-slate-100 rounded-lg"
            role="tablist"
            aria-label="Mode Grafik Tren"
          >
            {(
              [
                { key: 'mingguan', label: 'Mingguan (Sen–Jum)' },
                { key: 'harian', label: 'Harian' },
                { key: 'bulanan', label: 'Bulanan' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setTrendMode(tab.key);
                  setHoveredTrendIdx(null);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  trendMode === tab.key
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {trendItems.length === 0 ? (
          <div className="h-[220px] flex items-center justify-center border border-dashed border-slate-200 rounded-lg text-sm text-slate-500">
            Belum ada data cetak pada rentang tanggal yang dipilih.
          </div>
        ) : (
          <div className="relative w-full">
            <svg
              viewBox={`0 0 ${chartW} ${chartH}`}
              className="w-full h-[220px] overflow-visible"
              role="img"
              aria-label="Grafik batang tren cetak blangko KTP-el"
            >
              {/* Horizontal Gridlines */}
              {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                const y = padTop + plotH * (1 - ratio);
                const tickVal = Math.round(maxTrend * ratio);
                return (
                  <g key={ratio}>
                    <line
                      x1={padLeft}
                      y1={y}
                      x2={chartW - padRight}
                      y2={y}
                      stroke="#e2e8f0"
                      strokeDasharray={ratio === 0 ? undefined : '3 3'}
                    />
                    <text
                      x={padLeft - 8}
                      y={y + 3.5}
                      textAnchor="end"
                      className="fill-slate-400 text-[10px] font-mono tabular-nums"
                    >
                      {formatAngka(tickVal)}
                    </text>
                  </g>
                );
              })}

              {/* Bars */}
              {trendItems.map((item, idx) => {
                const step = plotW / trendItems.length;
                const barW = Math.min(44, Math.max(10, step * 0.58));
                const x = padLeft + idx * step + (step - barW) / 2;
                const barH = Math.max(3, (item.value / maxTrend) * plotH);
                const y = padTop + plotH - barH;
                const isHovered = hoveredTrendIdx === idx;

                return (
                  <g
                    key={item.id}
                    onMouseEnter={() => setHoveredTrendIdx(idx)}
                    onMouseLeave={() => setHoveredTrendIdx(null)}
                    className="cursor-pointer"
                  >
                    <rect
                      x={x}
                      y={y}
                      width={barW}
                      height={barH}
                      rx={4}
                      fill={isHovered ? '#1e40af' : '#2563eb'}
                      className="transition-colors duration-150"
                    />
                    {trendItems.length <= 12 && (
                      <text
                        x={x + barW / 2}
                        y={y - 6}
                        textAnchor="middle"
                        className="fill-slate-700 text-[10px] font-mono font-medium tabular-nums"
                      >
                        {formatAngka(item.value)}
                      </text>
                    )}
                    {(trendItems.length <= 10 || idx % Math.ceil(trendItems.length / 8) === 0) && (
                      <text
                        x={x + barW / 2}
                        y={padTop + plotH + 16}
                        textAnchor="middle"
                        className="fill-slate-500 text-[10px]"
                      >
                        {item.label}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>

            {hoveredTrendIdx !== null && trendItems[hoveredTrendIdx] && (
              <div className="mt-2 px-3 py-1.5 bg-slate-900 text-white rounded-md text-xs flex items-center justify-between">
                <span>
                  {trendItems[hoveredTrendIdx].fullLabel} · {trendItems[hoveredTrendIdx].sub}
                </span>
                <span className="font-mono font-semibold tabular-nums">
                  {formatAngka(trendItems[hoveredTrendIdx].value)} keping
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Right 5 cols: Rekap Per Operator Bar Chart */}
      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
        <div className="mb-4">
          <h3 className="text-base font-semibold text-slate-900">
            Perbandingan Cetak Per Operator
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Peringkat jumlah blangko tercetak pada rentang terpilih
          </p>
        </div>

        {analytics.operatorSummary.length === 0 ? (
          <div className="h-[220px] flex items-center justify-center border border-dashed border-slate-200 rounded-lg text-sm text-slate-500">
            Belum ada data operator pada periode ini.
          </div>
        ) : (
          <div className="space-y-3.5 flex-1 flex flex-col justify-center">
            {analytics.operatorSummary.map((op) => {
              const widthPct = Math.max(4, (op.totalCetak / maxOp) * 100);
              const isHovered = hoveredOpKey === op.operatorKey;
              return (
                <div
                  key={op.operatorKey}
                  onMouseEnter={() => setHoveredOpKey(op.operatorKey)}
                  onMouseLeave={() => setHoveredOpKey(null)}
                  className="group"
                >
                  <div className="flex items-baseline justify-between text-xs mb-1 gap-2">
                    <span className="font-medium text-slate-800 truncate">
                      {op.operatorNama}
                    </span>
                    <span className="font-mono tabular-nums text-slate-700 shrink-0">
                      <strong className="text-slate-900">{formatAngka(op.totalCetak)}</strong>{' '}
                      <span className="text-slate-400">({op.persentase.toFixed(1)}%)</span>
                    </span>
                  </div>
                  <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-colors duration-150 ${
                        isHovered ? 'bg-slate-900' : 'bg-blue-600'
                      }`}
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                  {isHovered && (
                    <div className="mt-1 text-[11px] text-slate-500 flex flex-wrap gap-x-2.5 gap-y-0.5">
                      <span>Berhasil: {formatAngka(op.totalBerhasil)}</span>
                      <span>Gagal: {formatAngka(op.totalGagal)}</span>
                      <span>Rekam Baru: {formatAngka(op.counts.perekamanBaru)}</span>
                      <span>Ubah Data: {formatAngka(op.counts.perubahanData)}</span>
                      <span>Hilang: {formatAngka(op.counts.ktpHilang)}</span>
                      <span>Rusak: {formatAngka(op.counts.ktpRusak)}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Bottom Full Width: Komposisi 7 Kategori & Status Hasil Cetak (Berhasil vs Gagal) */}
      <div className="lg:col-span-12 bg-white border border-slate-200 rounded-xl p-5 space-y-6">
        <div>
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Komposisi 7 Kategori Cetak Blangko KTP-el
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Rincian penggunaan blangko berdasarkan kolom kategori cetak di Google Form
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-600">
              Total Kategori:{' '}
              <strong className="text-slate-900">
                {formatAngka(analytics.periodTotal)} keping
              </strong>
            </span>
          </div>

          {/* Stacked proportional bar (7 Kategori) */}
          <div className="w-full h-3.5 bg-slate-100 rounded-md overflow-hidden flex mb-5">
            {analytics.periodTotal > 0 ? (
              PRINT_STATUS_LIST.map((meta) => {
                const count = analytics.periodCounts[meta.key];
                const pct = (count / analytics.periodTotal) * 100;
                if (pct <= 0) return null;
                return (
                  <div
                    key={meta.key}
                    style={{ width: `${pct}%`, backgroundColor: meta.color }}
                    title={`${meta.label}: ${formatAngka(count)} keping (${pct.toFixed(1)}%)`}
                    className="h-full border-r border-white/40 last:border-r-0"
                  />
                );
              })
            ) : (
              <div className="w-full h-full bg-slate-200" />
            )}
          </div>

          {/* 7 Kategori Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
            {PRINT_STATUS_LIST.map((meta) => {
              const count = analytics.periodCounts[meta.key];
              const pct =
                analytics.periodTotal > 0
                  ? ((count / analytics.periodTotal) * 100).toFixed(1)
                  : '0.0';
              return (
                <div
                  key={meta.key}
                  className="border border-slate-200 rounded-lg p-3 bg-slate-50/50"
                >
                  <div className="flex items-center gap-2 mb-1.5">
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: meta.color }}
                      aria-hidden="true"
                    />
                    <span className="text-xs font-medium text-slate-700 truncate">
                      {meta.label}
                    </span>
                  </div>
                  <div className="text-lg font-semibold font-mono tabular-nums text-slate-900">
                    {formatAngka(count)}
                  </div>
                  <div className="text-[11px] font-mono tabular-nums text-slate-500">
                    {pct}% dari total
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Status Hasil Cetak: Berhasil vs Gagal & Validasi Jumlah */}
        <div className="pt-5 border-t border-slate-200">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Ringkasan Status Cetak (Berhasil &amp; Gagal)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Jumlah cetak berdasarkan status hasil cetak harus sama dengan total 7 kategori
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-600">
              Total Status Cetak:{' '}
              <strong className="text-slate-900">
                {formatAngka(analytics.periodStatusTotal)} keping
              </strong>
            </span>
          </div>

          <div className="w-full h-3 bg-slate-100 rounded-md overflow-hidden flex mb-4">
            {analytics.periodStatusTotal > 0 ? (
              <>
                {analytics.periodBerhasil > 0 && (
                  <div
                    style={{
                      width: `${(analytics.periodBerhasil / analytics.periodStatusTotal) * 100}%`,
                    }}
                    title={`Berhasil: ${formatAngka(analytics.periodBerhasil)} keping`}
                    className="h-full bg-emerald-600 border-r border-white/40 last:border-r-0"
                  />
                )}
                {analytics.periodGagal > 0 && (
                  <div
                    style={{
                      width: `${(analytics.periodGagal / analytics.periodStatusTotal) * 100}%`,
                    }}
                    title={`Gagal: ${formatAngka(analytics.periodGagal)} keping`}
                    className="h-full bg-red-600"
                  />
                )}
              </>
            ) : (
              <div className="w-full h-full bg-slate-200" />
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="border border-emerald-200 bg-emerald-50/40 rounded-lg p-3.5">
              <div className="flex items-center gap-2 mb-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600 shrink-0" />
                <span className="text-xs font-medium text-slate-700">
                  Cetak Berhasil
                </span>
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-emerald-700">
                {formatAngka(analytics.periodBerhasil)}{' '}
                <span className="text-xs font-normal text-slate-500">keping</span>
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
                {analytics.periodStatusTotal > 0
                  ? ((analytics.periodBerhasil / analytics.periodStatusTotal) * 100).toFixed(1)
                  : '0.0'}
                % dari status cetak
              </div>
            </div>

            <div className="border border-red-200 bg-red-50/40 rounded-lg p-3.5">
              <div className="flex items-center gap-2 mb-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-red-600 shrink-0" />
                <span className="text-xs font-medium text-slate-700">
                  Cetak Gagal
                </span>
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-red-700">
                {formatAngka(analytics.periodGagal)}{' '}
                <span className="text-xs font-normal text-slate-500">keping</span>
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
                {analytics.periodStatusTotal > 0
                  ? ((analytics.periodGagal / analytics.periodStatusTotal) * 100).toFixed(1)
                  : '0.0'}
                % dari status cetak
              </div>
            </div>

            {(() => {
              const isMatched =
                analytics.periodTotal === analytics.periodStatusTotal &&
                analytics.mismatchRecords.length === 0;
              const diff = Math.abs(
                analytics.periodTotal - analytics.periodStatusTotal
              );
              return (
                <div
                  className={`border rounded-lg p-3.5 ${
                    isMatched
                      ? 'border-slate-200 bg-slate-50/70'
                      : 'border-amber-300 bg-amber-50'
                  }`}
                >
                  <div className="text-xs font-medium text-slate-700 mb-1">
                    Validasi Kategori vs Status Cetak
                  </div>
                  <div
                    className={`text-sm font-semibold ${
                      isMatched ? 'text-emerald-700' : 'text-amber-800'
                    }`}
                  >
                    {isMatched
                      ? 'Sesuai (Jumlah Sama)'
                      : `Selisih ${formatAngka(diff)} keping`}
                  </div>
                  <div className="text-[11px] font-mono tabular-nums text-slate-600 mt-1">
                    Kategori: {formatAngka(analytics.periodTotal)} · Status:{' '}
                    {formatAngka(analytics.periodStatusTotal)}
                    {analytics.mismatchRecords.length > 0 &&
                      ` (${analytics.mismatchRecords.length} baris beda)`}
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      </div>
    </div>
  );
};
