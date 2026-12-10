import React, { useState } from 'react';
import { Trash2, Plus } from 'lucide-react';
import { PRINT_STATUS_LIST, PrintRecord, StatusCounts } from '../types/ktp';
import {
  formatAngka,
  formatTanggalID,
  PeriodAnalytics,
} from '../utils/calculations';
import { emptyStatusCounts, sumStatusCounts } from '../utils/csvParser';

interface PeriodRecapViewProps {
  analytics: PeriodAnalytics;
  knownOperators: string[];
  canEdit: boolean;
  onAddManualRecord: (record: Omit<PrintRecord, 'id' | 'timestamp'>) => void;
  onDeleteRecord: (id: string) => void;
}

type SubView = 'operator' | 'mingguan' | 'bulanan' | 'harian-log';

export const PeriodRecapView: React.FC<PeriodRecapViewProps> = ({
  analytics,
  knownOperators,
  canEdit,
  onAddManualRecord,
  onDeleteRecord,
}) => {
  const [subView, setSubView] = useState<SubView>('mingguan');
  const [showManualForm, setShowManualForm] = useState(false);

  const today = new Date().toISOString().slice(0, 10);
  const [tanggalCetak, setTanggalCetak] = useState(today);
  const [operatorNama, setOperatorNama] = useState('');
  const [lokasiPelayanan, setLokasiPelayanan] = useState(
    'Kantor Disdukcapil Mempawah'
  );
  const [email, setEmail] = useState('');
  const [counts, setCounts] = useState<StatusCounts>(emptyStatusCounts());
  const [berhasilCount, setBerhasilCount] = useState(0);
  const [gagalCount, setGagalCount] = useState(0);
  const [formError, setFormError] = useState('');

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    if (!operatorNama.trim() || !tanggalCetak) {
      setFormError('Nama operator dan tanggal cetak wajib diisi.');
      return;
    }
    const totalKategori = sumStatusCounts(counts);
    const totalOutcome = berhasilCount + gagalCount;
    if (totalKategori <= 0) {
      setFormError('Minimal satu kolom kategori cetak harus bernilai lebih dari 0.');
      return;
    }
    if (totalKategori !== totalOutcome) {
      setFormError(
        `Jumlah 7 kategori (${formatAngka(totalKategori)}) harus sama dengan jumlah status cetak Berhasil + Gagal (${formatAngka(totalOutcome)}).`
      );
      return;
    }
    setFormError('');
    onAddManualRecord({
      email: email.trim(),
      tanggalCetak,
      lokasiPelayanan: lokasiPelayanan.trim() || 'Kantor Disdukcapil Mempawah',
      operatorNama: operatorNama.trim().replace(/\s+/g, ' '),
      counts: { ...counts },
      berhasil: berhasilCount,
      gagal: gagalCount,
      totalCetak: totalKategori,
    });
    setCounts(emptyStatusCounts());
    setBerhasilCount(0);
    setGagalCount(0);
    setShowManualForm(false);
  };

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div
          className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg"
          role="tablist"
          aria-label="Jenis Tabel Rekapitulasi"
        >
          {(
            [
              { key: 'mingguan', label: 'Per Minggu (Sen–Jum)' },
              { key: 'bulanan', label: 'Per Bulan & Operator' },
              { key: 'operator', label: 'Per Operator (Periode)' },
              { key: 'harian-log', label: 'Log Respons Google Form' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setSubView(tab.key)}
              className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                subView === tab.key
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {canEdit && (
          <button
            type="button"
            onClick={() => setShowManualForm((prev) => !prev)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{showManualForm ? 'Tutup Form Manual' : 'Tambah Laporan Manual'}</span>
          </button>
        )}
      </div>

      {/* Optional Manual Entry Form */}
      {canEdit && showManualForm && (
        <form
          onSubmit={handleManualSubmit}
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Input Laporan Cetak Harian Manual
              </h3>
              <p className="text-xs text-slate-500">
                Gunakan formulir ini jika perlu menambahkan laporan susulan di luar sinkronisasi Google Form.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Tanggal Cetak
              </label>
              <input
                type="date"
                value={tanggalCetak}
                onChange={(e) => setTanggalCetak(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Operator Cetak
              </label>
              <input
                type="text"
                list="known-operators-recap"
                value={operatorNama}
                onChange={(e) => setOperatorNama(e.target.value)}
                placeholder="Nama Operator"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                required
              />
              <datalist id="known-operators-recap">
                {knownOperators.map((op) => (
                  <option key={op} value={op} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Lokasi Pelayanan
              </label>
              <input
                type="text"
                value={lokasiPelayanan}
                onChange={(e) => setLokasiPelayanan(e.target.value)}
                placeholder="Kantor Disdukcapil / MPP"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Email Pelapor (Opsional)
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="operator@mempawah.go.id"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          <div className="space-y-3">
            <div className="text-xs font-medium text-slate-600">
              Jumlah Berdasarkan 7 Kategori Cetak:
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
              {PRINT_STATUS_LIST.map((meta) => (
                <div key={meta.key}>
                  <label className="block text-xs font-medium text-slate-700 mb-1 truncate">
                    {meta.label}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={counts[meta.key]}
                    onChange={(e) =>
                      setCounts((prev) => ({
                        ...prev,
                        [meta.key]: Math.max(0, parseInt(e.target.value || '0', 10) || 0),
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
            <div>
              <label className="block text-xs font-medium text-emerald-800 mb-1">
                Status Cetak: Berhasil
              </label>
              <input
                type="number"
                min={0}
                value={berhasilCount}
                onChange={(e) =>
                  setBerhasilCount(Math.max(0, parseInt(e.target.value || '0', 10) || 0))
                }
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-emerald-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-red-800 mb-1">
                Status Cetak: Gagal
              </label>
              <input
                type="number"
                min={0}
                value={gagalCount}
                onChange={(e) =>
                  setGagalCount(Math.max(0, parseInt(e.target.value || '0', 10) || 0))
                }
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-red-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500"
              />
            </div>
            <div className="text-xs text-slate-600 font-mono tabular-nums">
              <div>
                Total Kategori: <strong className="text-slate-900">{formatAngka(sumStatusCounts(counts))}</strong>
              </div>
              <div>
                Berhasil + Gagal:{' '}
                <strong
                  className={
                    sumStatusCounts(counts) === berhasilCount + gagalCount
                      ? 'text-emerald-700'
                      : 'text-red-700'
                  }
                >
                  {formatAngka(berhasilCount + gagalCount)}
                </strong>
              </div>
            </div>
          </div>

          {formError && <p className="text-xs text-red-600">{formError}</p>}

          <div className="flex items-center justify-between pt-2">
            <span className="text-xs text-slate-600">
              Total Blangko Dicetak:{' '}
              <strong className="font-mono tabular-nums text-slate-900">
                {formatAngka(sumStatusCounts(counts))} keping
              </strong>
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowManualForm(false)}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Simpan Laporan
              </button>
            </div>
          </div>
        </form>
      )}

      {/* TABLE 1: Rekap Mingguan (Senin - Jumat) */}
      {subView === 'mingguan' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Rekapitulasi Mingguan (Senin – Jumat)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Pengelompokan laporan cetak berdasarkan 7 kategori serta status hasil cetak Berhasil &amp; Gagal
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {analytics.weeklySummary.length} minggu tercatat
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4 whitespace-nowrap">Rentang Minggu (Senin–Jumat)</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Laporan</th>
                  {PRINT_STATUS_LIST.map((s) => (
                    <th key={s.key} className="py-3 px-3 text-right whitespace-nowrap">
                      {s.shortLabel}
                    </th>
                  ))}
                  <th className="py-3 px-3 text-right whitespace-nowrap text-emerald-700">
                    Berhasil
                  </th>
                  <th className="py-3 px-3 text-right whitespace-nowrap text-red-700">
                    Gagal
                  </th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Total Cetak</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {analytics.weeklySummary.length === 0 ? (
                  <tr>
                    <td colSpan={12} className="py-10 text-center text-sm text-slate-500">
                      Belum ada data laporan pada rentang tanggal yang dipilih.
                    </td>
                  </tr>
                ) : (
                  analytics.weeklySummary.map((w) => (
                    <tr key={w.weekKey} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 font-medium text-slate-900 whitespace-nowrap">
                        {w.label}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600">
                        {formatAngka(w.jumlahLaporan)}
                      </td>
                      {PRINT_STATUS_LIST.map((s) => (
                        <td
                          key={s.key}
                          className="py-3 px-3 text-right font-mono tabular-nums text-slate-700"
                        >
                          {formatAngka(w.counts[s.key])}
                        </td>
                      ))}
                      <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-emerald-700">
                        {formatAngka(w.totalBerhasil)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-red-700">
                        {formatAngka(w.totalGagal)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {formatAngka(w.totalCetak)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {analytics.weeklySummary.length > 0 && (
                <tfoot>
                  <tr className="bg-slate-100/80 border-t border-slate-200 text-sm font-semibold text-slate-900">
                    <td className="py-3 px-4">Total Keseluruhan Periode</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">
                      {formatAngka(analytics.filteredRecords.length)}
                    </td>
                    {PRINT_STATUS_LIST.map((s) => (
                      <td
                        key={s.key}
                        className="py-3 px-3 text-right font-mono tabular-nums"
                      >
                        {formatAngka(analytics.periodCounts[s.key])}
                      </td>
                    ))}
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-emerald-700">
                      {formatAngka(analytics.periodBerhasil)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-red-700">
                      {formatAngka(analytics.periodGagal)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-blue-700">
                      {formatAngka(analytics.periodTotal)}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}

      {/* TABLE 2: Rekap Bulanan Per Operator + Total Keseluruhan */}
      {subView === 'bulanan' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Rekapitulasi Per Bulan Per Nama Operator
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Akumulasi bulanan hasil cetak per operator lengkap dengan status Berhasil &amp; Gagal
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {analytics.monthlyOperatorSummary.length} baris rekap
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4 whitespace-nowrap">Bulan</th>
                  <th className="py-3 px-4 whitespace-nowrap">Operator Cetak</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Laporan</th>
                  {PRINT_STATUS_LIST.map((s) => (
                    <th key={s.key} className="py-3 px-3 text-right whitespace-nowrap">
                      {s.shortLabel}
                    </th>
                  ))}
                  <th className="py-3 px-3 text-right whitespace-nowrap text-emerald-700">
                    Berhasil
                  </th>
                  <th className="py-3 px-3 text-right whitespace-nowrap text-red-700">
                    Gagal
                  </th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Total Cetak</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {analytics.monthlyOperatorSummary.length === 0 ? (
                  <tr>
                    <td colSpan={13} className="py-10 text-center text-sm text-slate-500">
                      Belum ada data laporan bulanan pada rentang tanggal yang dipilih.
                    </td>
                  </tr>
                ) : (
                  analytics.monthlyOperatorSummary.map((row) => (
                    <tr
                      key={`${row.monthKey}-${row.operatorKey}`}
                      className="hover:bg-slate-50/70 transition-colors"
                    >
                      <td className="py-3 px-4 font-medium text-slate-700 whitespace-nowrap">
                        {row.monthLabel}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-900 whitespace-nowrap">
                        {row.operatorNama}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600">
                        {formatAngka(row.jumlahLaporan)}
                      </td>
                      {PRINT_STATUS_LIST.map((s) => (
                        <td
                          key={s.key}
                          className="py-3 px-3 text-right font-mono tabular-nums text-slate-700"
                        >
                          {formatAngka(row.counts[s.key])}
                        </td>
                      ))}
                      <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-emerald-700">
                        {formatAngka(row.totalBerhasil)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-red-700">
                        {formatAngka(row.totalGagal)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {formatAngka(row.totalCetak)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {analytics.monthlyOperatorSummary.length > 0 && (
                <tfoot>
                  <tr className="bg-slate-100/80 border-t border-slate-200 text-sm font-semibold text-slate-900">
                    <td colSpan={2} className="py-3 px-4">
                      Total Keseluruhan
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">
                      {formatAngka(analytics.filteredRecords.length)}
                    </td>
                    {PRINT_STATUS_LIST.map((s) => (
                      <td
                        key={s.key}
                        className="py-3 px-3 text-right font-mono tabular-nums"
                      >
                        {formatAngka(analytics.periodCounts[s.key])}
                      </td>
                    ))}
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-emerald-700">
                      {formatAngka(analytics.periodBerhasil)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-red-700">
                      {formatAngka(analytics.periodGagal)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-blue-700">
                      {formatAngka(analytics.periodTotal)}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}

      {/* TABLE 3: Rekap Per Operator (Periode Dipilih) & Lokasi */}
      {subView === 'operator' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Rekapitulasi Per Nama Operator (Rentang Dipilih)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Rincian jumlah cetak tiap operator berdasarkan 7 kategori dan status Berhasil / Gagal
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4 whitespace-nowrap">Operator Cetak</th>
                    <th className="py-3 px-4 whitespace-nowrap">Lokasi Utama</th>
                    <th className="py-3 px-3 text-right whitespace-nowrap">Laporan</th>
                    {PRINT_STATUS_LIST.map((s) => (
                      <th key={s.key} className="py-3 px-3 text-right whitespace-nowrap">
                        {s.shortLabel}
                      </th>
                    ))}
                    <th className="py-3 px-3 text-right whitespace-nowrap text-emerald-700">
                      Berhasil
                    </th>
                    <th className="py-3 px-3 text-right whitespace-nowrap text-red-700">
                      Gagal
                    </th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Total</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Porsi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {analytics.operatorSummary.length === 0 ? (
                    <tr>
                      <td colSpan={14} className="py-10 text-center text-sm text-slate-500">
                        Belum ada data operator pada rentang tanggal yang dipilih.
                      </td>
                    </tr>
                  ) : (
                    analytics.operatorSummary.map((op) => (
                      <tr key={op.operatorKey} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-4 font-medium text-slate-900 whitespace-nowrap">
                          {op.operatorNama}
                        </td>
                        <td className="py-3 px-4 text-slate-600 text-xs whitespace-nowrap">
                          {op.lokasiUtama}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600">
                          {formatAngka(op.jumlahLaporan)}
                        </td>
                        {PRINT_STATUS_LIST.map((s) => (
                          <td
                            key={s.key}
                            className="py-3 px-3 text-right font-mono tabular-nums text-slate-700"
                          >
                            {formatAngka(op.counts[s.key])}
                          </td>
                        ))}
                        <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-emerald-700">
                          {formatAngka(op.totalBerhasil)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-red-700">
                          {formatAngka(op.totalGagal)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {formatAngka(op.totalCetak)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500">
                          {op.persentase.toFixed(1)}%
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {analytics.operatorSummary.length > 0 && (
                  <tfoot>
                    <tr className="bg-slate-100/80 border-t border-slate-200 text-sm font-semibold text-slate-900">
                      <td colSpan={2} className="py-3 px-4">
                        Total Keseluruhan
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        {formatAngka(analytics.filteredRecords.length)}
                      </td>
                      {PRINT_STATUS_LIST.map((s) => (
                        <td
                          key={s.key}
                          className="py-3 px-3 text-right font-mono tabular-nums"
                        >
                          {formatAngka(analytics.periodCounts[s.key])}
                        </td>
                      ))}
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-emerald-700">
                        {formatAngka(analytics.periodBerhasil)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-red-700">
                        {formatAngka(analytics.periodGagal)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-blue-700">
                        {formatAngka(analytics.periodTotal)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        100%
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>

          {analytics.locationSummary.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200">
                <h3 className="text-base font-semibold text-slate-900">
                  Rekapitulasi Per Lokasi Pelayanan
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-4">Lokasi Pelayanan</th>
                      <th className="py-3 px-4 text-right">Jumlah Laporan</th>
                      <th className="py-3 px-4 text-right text-emerald-700">Berhasil</th>
                      <th className="py-3 px-4 text-right text-red-700">Gagal</th>
                      <th className="py-3 px-4 text-right">Total Blangko Tercetak</th>
                      <th className="py-3 px-4 text-right">Persentase</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {analytics.locationSummary.map((loc) => (
                      <tr key={loc.lokasi} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-medium text-slate-900">{loc.lokasi}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600">
                          {formatAngka(loc.jumlahLaporan)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-emerald-700">
                          {formatAngka(loc.totalBerhasil)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-red-700">
                          {formatAngka(loc.totalGagal)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {formatAngka(loc.totalCetak)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600">
                          {loc.persentase.toFixed(1)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TABLE 4: Log Respons Google Form */}
      {subView === 'harian-log' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Log Data Respons Google Form
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Menampilkan 14 kolom sesuai struktur spreadsheet (Timestamp, Email Address, Tanggal Cetak, Lokasi Pelayanan, Operator Cetak, 7 Kategori, Berhasil, Gagal)
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {formatAngka(analytics.filteredRecords.length)} baris data
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4 whitespace-nowrap">Tanggal Cetak</th>
                  <th className="py-3 px-4 whitespace-nowrap">Operator Cetak &amp; Email</th>
                  <th className="py-3 px-4 whitespace-nowrap">Lokasi Pelayanan</th>
                  {PRINT_STATUS_LIST.map((s) => (
                    <th key={s.key} className="py-3 px-2.5 text-right whitespace-nowrap">
                      {s.shortLabel}
                    </th>
                  ))}
                  <th className="py-3 px-2.5 text-right whitespace-nowrap text-emerald-700">
                    Berhasil
                  </th>
                  <th className="py-3 px-2.5 text-right whitespace-nowrap text-red-700">
                    Gagal
                  </th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Total</th>
                  {canEdit && (
                    <th className="py-3 px-3 text-center whitespace-nowrap">Aksi</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {analytics.filteredRecords.length === 0 ? (
                  <tr>
                    <td
                      colSpan={canEdit ? 14 : 13}
                      className="py-10 text-center text-sm text-slate-500"
                    >
                      Belum ada respons Google Form pada periode ini.
                    </td>
                  </tr>
                ) : (
                  analytics.filteredRecords.map((rec) => {
                    const kategoriSum = sumStatusCounts(rec.counts);
                    const berhasil =
                      typeof rec.berhasil === 'number' ? rec.berhasil : kategoriSum;
                    const gagal = typeof rec.gagal === 'number' ? rec.gagal : 0;
                    const hasMismatch = kategoriSum !== berhasil + gagal;

                    return (
                      <tr
                        key={rec.id}
                        className={`transition-colors ${
                          hasMismatch
                            ? 'bg-amber-50/70 hover:bg-amber-50'
                            : 'hover:bg-slate-50/70'
                        }`}
                      >
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-medium text-slate-900">
                            {formatTanggalID(rec.tanggalCetak)}
                          </div>
                          <div className="text-[11px] font-mono text-slate-400">
                            {rec.timestamp}
                          </div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-medium text-slate-900">{rec.operatorNama}</div>
                          <div className="text-[11px] text-slate-500">
                            {rec.email || 'Tanpa email'}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                          {rec.lokasiPelayanan}
                        </td>
                        {PRINT_STATUS_LIST.map((s) => (
                          <td
                            key={s.key}
                            className="py-3 px-2.5 text-right font-mono tabular-nums text-slate-700"
                          >
                            {formatAngka(rec.counts[s.key])}
                          </td>
                        ))}
                        <td className="py-3 px-2.5 text-right font-mono tabular-nums font-medium text-emerald-700">
                          {formatAngka(berhasil)}
                        </td>
                        <td className="py-3 px-2.5 text-right font-mono tabular-nums font-medium text-red-700">
                          {formatAngka(gagal)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                          <span>{formatAngka(rec.totalCetak)}</span>
                          {hasMismatch && (
                            <div className="text-[10px] font-sans font-medium text-amber-700">
                              Selisih ({formatAngka(kategoriSum)} vs {formatAngka(berhasil + gagal)})
                            </div>
                          )}
                        </td>
                        {canEdit && (
                          <td className="py-3 px-3 text-center">
                            <button
                              type="button"
                              onClick={() => onDeleteRecord(rec.id)}
                              title="Hapus baris ini"
                              aria-label={`Hapus laporan ${rec.operatorNama} tanggal ${rec.tanggalCetak}`}
                              className="p-1.5 text-slate-400 hover:text-red-600 rounded-md hover:bg-red-50 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
