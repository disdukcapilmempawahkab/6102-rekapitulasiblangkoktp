import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  PackagePlus,
  Trash2,
  ArrowRightLeft,
  Lock,
} from 'lucide-react';
import {
  AccessRole,
  AmprahRecord,
  AuditLogEntry,
  GrantStockRecord,
  SecurityConfig,
} from '../types/ktp';
import {
  formatAngka,
  formatTanggalID,
  GlobalStockSnapshot,
  normalizeOperatorKey,
} from '../utils/calculations';
import { verifyPassword } from '../utils/security';

interface StockOperatorViewProps {
  stock: GlobalStockSnapshot;
  grants: GrantStockRecord[];
  amprahList: AmprahRecord[];
  knownOperators: string[];
  ambangBatasMeja: number;
  accessRole: AccessRole;
  staffOperatorNama?: string;
  securityConfig: SecurityConfig;
  onAddGrant: (grant: Omit<GrantStockRecord, 'id'>) => void;
  onDeleteGrant: (id: string) => void;
  onAddAmprah: (amprah: Omit<AmprahRecord, 'id'>) => void;
  onDeleteAmprah: (id: string) => void;
  onAddAuditLog: (
    actor: string,
    role: AuditLogEntry['role'],
    action: string,
    detail: string
  ) => void;
}

export const StockOperatorView: React.FC<StockOperatorViewProps> = ({
  stock,
  grants,
  amprahList,
  knownOperators,
  ambangBatasMeja,
  accessRole,
  staffOperatorNama = '',
  securityConfig,
  onAddGrant,
  onDeleteGrant,
  onAddAmprah,
  onDeleteAmprah,
  onAddAuditLog,
}) => {
  const today = new Date().toISOString().slice(0, 10);

  // Amprah Form State (Protected per Operator)
  const [ampTanggal, setAmpTanggal] = useState(today);
  const [ampOperator, setAmpOperator] = useState('');
  const [ampJumlah, setAmpJumlah] = useState('500');
  const [ampCatatan, setAmpCatatan] = useState('');
  const [ampPassword, setAmpPassword] = useState('');
  const [ampError, setAmpError] = useState('');
  const [ampSuccess, setAmpSuccess] = useState('');

  // Hibah Form State (Protected by Petugas Ruang Khusus)
  const [grantTanggal, setGrantTanggal] = useState(today);
  const [grantSumber, setGrantSumber] = useState('Hibah Ditjen Dukcapil Kemendagri RI');
  const [grantBA, setGrantBA] = useState('');
  const [grantJumlah, setGrantJumlah] = useState('20000');
  const [grantCatatan, setGrantCatatan] = useState('');
  const [grantPassword, setGrantPassword] = useState('');
  const [grantError, setGrantError] = useState('');
  const [grantSuccess, setGrantSuccess] = useState('');

  // Delete Verification Modal-Inline State
  const [pendingDelete, setPendingDelete] = useState<
    | { type: 'amprah'; item: AmprahRecord }
    | { type: 'grant'; item: GrantStockRecord }
    | null
  >(null);
  const [deletePass, setDeletePass] = useState('');
  const [deleteError, setDeleteError] = useState('');

  const canManageGrants = accessRole === 'admin' || accessRole === 'petugas_gudang';
  const selectedOpKey = normalizeOperatorKey(ampOperator);
  const matchedOpCred = securityConfig.operatorCredentials.find(
    (c) => c.operatorKey === selectedOpKey
  );
  const ampRequiresPin = Boolean(matchedOpCred);
  const grantRequiresPin = Boolean(
    securityConfig.petugasGudangCredential || securityConfig.adminCredential
  );

  const verifyOperatorOrAdmin = async (
    operatorNama: string,
    password: string
  ): Promise<{ ok: boolean; via: 'Operator' | 'Admin'; error?: string }> => {
    const key = normalizeOperatorKey(operatorNama);
    const opCred = securityConfig.operatorCredentials.find(
      (c) => c.operatorKey === key
    );

    if (!opCred) {
      return {
        ok: true,
        via: accessRole === 'admin' ? 'Admin' : 'Operator',
      };
    }

    if (await verifyPassword(password, opCred.credential)) {
      return { ok: true, via: 'Operator' };
    }

    if (await verifyPassword(password, securityConfig.adminCredential)) {
      return { ok: true, via: 'Admin' };
    }

    return {
      ok: false,
      via: 'Operator',
      error: `PIN / kata sandi untuk operator "${operatorNama}" tidak sesuai.`,
    };
  };

  const verifyPetugasOrAdmin = async (
    password: string
  ): Promise<{ ok: boolean; via: 'Petugas Gudang' | 'Admin' }> => {
    if (!canManageGrants) {
      return { ok: false, via: 'Petugas Gudang' };
    }
    if (!grantRequiresPin) {
      return { ok: true, via: accessRole === 'admin' ? 'Admin' : 'Petugas Gudang' };
    }
    if (await verifyPassword(password, securityConfig.petugasGudangCredential)) {
      return { ok: true, via: 'Petugas Gudang' };
    }
    if (await verifyPassword(password, securityConfig.adminCredential)) {
      return { ok: true, via: 'Admin' };
    }
    return { ok: false, via: 'Petugas Gudang' };
  };

  const handleAmprahSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAmpError('');
    setAmpSuccess('');

    const cleanName = ampOperator.trim().replace(/\s+/g, ' ');
    const jumlah = parseInt(ampJumlah, 10);
    if (!cleanName || !ampTanggal || Number.isNaN(jumlah) || jumlah <= 0) {
      setAmpError('Isi tanggal, nama operator, dan jumlah keping (> 0) dengan benar.');
      return;
    }
    if (ampRequiresPin && !ampPassword) {
      setAmpError('Masukkan PIN / kata sandi pribadi operator untuk memverifikasi pengambilan blangko.');
      return;
    }

    const auth = await verifyOperatorOrAdmin(cleanName, ampPassword);
    if (!auth.ok) {
      setAmpError(auth.error || 'Verifikasi PIN gagal.');
      return;
    }

    onAddAmprah({
      tanggal: ampTanggal,
      operatorNama: cleanName,
      jumlah,
      catatan: ampCatatan.trim(),
    });
    onAddAuditLog(
      auth.via === 'Admin' ? `Admin (atas nama ${cleanName})` : cleanName,
      auth.via,
      'Catat Amprah Blangko',
      `Mengambil ${formatAngka(jumlah)} keping pada ${formatTanggalID(ampTanggal)}`
    );

    setAmpOperator('');
    setAmpCatatan('');
    setAmpPassword('');
    setAmpSuccess(
      `Pengambilan ${formatAngka(jumlah)} keping oleh ${cleanName} tercatat (${auth.via}).`
    );
  };

  const handleGrantSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGrantError('');
    setGrantSuccess('');

    if (!canManageGrants) {
      setGrantError('Pencatatan stok Hibah masuk hanya untuk akun Google Petugas Ruang Khusus atau Admin.');
      return;
    }

    const jumlah = parseInt(grantJumlah, 10);
    if (!grantSumber.trim() || !grantTanggal || Number.isNaN(jumlah) || jumlah <= 0) {
      setGrantError('Isi tanggal terima, sumber hibah, dan jumlah keping (> 0).');
      return;
    }
    if (grantRequiresPin && !grantPassword) {
      setGrantError(
        'Masukkan PIN verifikasi Petugas Ruang Khusus Blangko untuk menyimpan stok hibah masuk.'
      );
      return;
    }

    const auth = await verifyPetugasOrAdmin(grantPassword);
    if (!auth.ok) {
      setGrantError('PIN Petugas Ruang Khusus Blangko atau Admin tidak sesuai.');
      return;
    }

    onAddGrant({
      tanggal: grantTanggal,
      sumber: grantSumber.trim(),
      nomorBeritaAcara: grantBA.trim(),
      jumlah,
      catatan: grantCatatan.trim(),
    });
    onAddAuditLog(
      auth.via,
      auth.via,
      'Tambah Stok Hibah Ruang Khusus',
      `+${formatAngka(jumlah)} keping (${grantSumber.trim()})`
    );

    setGrantBA('');
    setGrantCatatan('');
    setGrantPassword('');
    setGrantSuccess(
      `Stok masuk +${formatAngka(jumlah)} keping berhasil disimpan ke Cloud (${auth.via}).`
    );
  };

  const pendingDeleteRequiresPin =
    pendingDelete?.type === 'amprah'
      ? Boolean(
          securityConfig.operatorCredentials.find(
            (c) =>
              c.operatorKey ===
              normalizeOperatorKey(pendingDelete.item.operatorNama)
          )
        )
      : grantRequiresPin;

  const handleConfirmDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingDelete) return;
    setDeleteError('');

    if (pendingDeleteRequiresPin && !deletePass) {
      setDeleteError('Masukkan PIN verifikasi terlebih dahulu.');
      return;
    }

    if (pendingDelete.type === 'amprah') {
      const auth = await verifyOperatorOrAdmin(
        pendingDelete.item.operatorNama,
        deletePass
      );
      if (!auth.ok) {
        setDeleteError(
          auth.error || 'Kata sandi operator / Admin tidak sesuai.'
        );
        return;
      }
      onDeleteAmprah(pendingDelete.item.id);
      onAddAuditLog(
        auth.via === 'Admin'
          ? `Admin (atas nama ${pendingDelete.item.operatorNama})`
          : pendingDelete.item.operatorNama,
        auth.via,
        'Hapus Riwayat Amprah',
        `Menghapus pengambilan ${formatAngka(pendingDelete.item.jumlah)} keping tgl ${formatTanggalID(pendingDelete.item.tanggal)}`
      );
    } else {
      const auth = await verifyPetugasOrAdmin(deletePass);
      if (!auth.ok) {
        setDeleteError('Kata sandi Petugas Ruang Khusus atau Admin tidak sesuai.');
        return;
      }
      onDeleteGrant(pendingDelete.item.id);
      onAddAuditLog(
        auth.via,
        auth.via,
        'Hapus Riwayat Hibah',
        `Menghapus stok masuk ${formatAngka(pendingDelete.item.jumlah)} keping (${pendingDelete.item.sumber})`
      );
    }

    setPendingDelete(null);
    setDeletePass('');
  };

  const prefillAmprahOperator = (operatorNama: string) => {
    setAmpOperator(operatorNama);
    setAmpTanggal(today);
    setAmpJumlah('500');
    setAmpError('');
    setAmpSuccess('');
    const el = document.getElementById('form-amprah-operator');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const defaultAmpOp = ampOperator || staffOperatorNama;

  return (
    <div className="space-y-6">
      {/* Formula Explanation Banner */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h3 className="text-base font-semibold text-slate-900">
            Alur Perhitungan Real-Time Ruang Blangko &amp; Laci Meja Operator
          </h3>
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
            <Lock className="w-3.5 h-3.5" />
            <span>Perubahan Terproteksi Kata Sandi Terenkripsi</span>
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
            <div className="font-semibold text-slate-900 mb-1">
              1. Ruang Khusus Penyimpanan Blangko
            </div>
            <p className="text-slate-600 leading-relaxed">
              <span className="font-mono tabular-nums font-medium text-slate-800">
                {formatAngka(stock.totalHibahMasuk)}
              </span>{' '}
              (Hibah Masuk) −{' '}
              <span className="font-mono tabular-nums font-medium text-slate-800">
                {formatAngka(stock.totalDiambilOperator)}
              </span>{' '}
              (Amprah Operator) ={' '}
              <strong className="font-mono tabular-nums text-blue-700">
                {formatAngka(stock.sisaRuangKhusus)} keping
              </strong>
            </p>
          </div>

          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
            <div className="font-semibold text-slate-900 mb-1">
              2. Laci Meja Operator (Otomatis Google Form)
            </div>
            <p className="text-slate-600 leading-relaxed">
              <span className="font-mono tabular-nums font-medium text-slate-800">
                {formatAngka(stock.totalDiambilOperator)}
              </span>{' '}
              (Total Amprah) −{' '}
              <span className="font-mono tabular-nums font-medium text-slate-800">
                {formatAngka(stock.totalDicetakAllTime)}
              </span>{' '}
              (Total Cetak Form) ={' '}
              <strong className="font-mono tabular-nums text-slate-900">
                {formatAngka(stock.totalSisaDiMejaSemua)} keping
              </strong>
            </p>
          </div>

          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
            <div className="font-semibold text-slate-900 mb-1">
              3. Total Sisa Blangko Instansi Keseluruhan
            </div>
            <p className="text-slate-600 leading-relaxed">
              Sisa Ruang Khusus + Sisa Meja Operator ={' '}
              <strong className="font-mono tabular-nums text-emerald-700">
                {formatAngka(stock.totalSisaInstansi)} keping
              </strong>{' '}
              tersedia di Disdukcapil Mempawah
            </p>
          </div>
        </div>
      </div>

      {/* Real-time Sisa Blangko di Meja Per Operator */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Pemantauan Real-Time Sisa Blangko di Laci Meja Operator
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Peringatan otomatis aktif apabila sisa di meja operator ≤ {ambangBatasMeja} keping agar segera melakukan amprah kembali
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4 whitespace-nowrap">Nama Operator</th>
                <th className="py-3 px-4 whitespace-nowrap">Lokasi</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Total Amprah</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Total Tercetak</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Sisa di Laci Meja</th>
                <th className="py-3 px-4 whitespace-nowrap">Amprah Terakhir</th>
                <th className="py-3 px-4 whitespace-nowrap">Status Laci</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Tindakan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {stock.operatorDeskStocks.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-sm text-slate-500">
                    Belum ada catatan pengambilan (amprah) maupun laporan cetak operator.
                  </td>
                </tr>
              ) : (
                stock.operatorDeskStocks.map((op) => (
                  <tr key={op.operatorKey} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-4 font-medium text-slate-900 whitespace-nowrap">
                      {op.operatorNama}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {op.lokasiTerakhir}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {formatAngka(op.totalDiambil)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {formatAngka(op.totalDicetakAllTime)}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono tabular-nums font-semibold ${
                        op.statusStok === 'aman'
                          ? 'text-slate-900'
                          : op.statusStok === 'rendah'
                          ? 'text-amber-700'
                          : 'text-red-700'
                      }`}
                    >
                      {formatAngka(op.sisaDiMeja)} keping
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {op.terakhirAmprahTanggal ? (
                        <span>
                          {formatTanggalID(op.terakhirAmprahTanggal)} ({formatAngka(op.terakhirAmprahJumlah)})
                        </span>
                      ) : (
                        <span className="text-slate-400">Belum pernah</span>
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {op.statusStok === 'aman' && (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>Aman</span>
                        </span>
                      )}
                      {op.statusStok === 'rendah' && (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span>Segera Amprah</span>
                        </span>
                      )}
                      {op.statusStok === 'habis' && (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span>Habis / Cek Input</span>
                        </span>
                      )}
                      {op.statusStok === 'belum_amprah' && (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span>Belum Catat Amprah</span>
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => prefillAmprahOperator(op.operatorNama)}
                        className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md transition-colors cursor-pointer"
                      >
                        Amprah Lagi
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Forms Grid: Amprah Operator (per-operator password) & Hibah Kemendagri (Petugas Gudang password) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Form Amprah */}
        <form
          id="form-amprah-operator"
          onSubmit={handleAmprahSubmit}
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-start gap-3">
            <div className="p-2 bg-slate-100 rounded-lg text-slate-700 shrink-0">
              <ArrowRightLeft className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Catat Pengambilan Blangko (Amprah Operator)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Dilindungi kata sandi pribadi masing-masing operator agar tidak diubah sembarang orang
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Tanggal Pengambilan
              </label>
              <input
                type="date"
                value={ampTanggal}
                onChange={(e) => setAmpTanggal(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Jumlah Diambil (Keping)
              </label>
              <input
                type="number"
                min={1}
                value={ampJumlah}
                onChange={(e) => setAmpJumlah(e.target.value)}
                placeholder="500"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                required
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nama Operator (harus sama dengan Nama Opt di Google Form)
              </label>
              <input
                type="text"
                list="known-operators-amprah"
                value={ampOperator}
                onChange={(e) => setAmpOperator(e.target.value)}
                placeholder={defaultAmpOp || 'Contoh: Rizky Pratama'}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                required
              />
              <datalist id="known-operators-amprah">
                {knownOperators.map((op) => (
                  <option key={op} value={op} />
                ))}
              </datalist>
              {ampOperator.trim() && (
                <p className="text-[11px] mt-1 text-slate-500">
                  {matchedOpCred
                    ? `PIN verifikasi loket untuk ${matchedOpCred.operatorNama} aktif.`
                    : 'Tersinkron langsung ke Cloud via akun Google Anda.'}
                </p>
              )}
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Keterangan / Catatan (Opsional)
              </label>
              <input
                type="text"
                value={ampCatatan}
                onChange={(e) => setAmpCatatan(e.target.value)}
                placeholder="Misal: Amprah loket pelayanan / sisa laci sebelumnya 10 keping"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            {ampRequiresPin && (
              <div className="sm:col-span-2 pt-2 border-t border-slate-100">
                <label className="block text-xs font-medium text-slate-800 mb-1">
                  PIN / Kata Sandi Operator yang Bersangkutan (Wajib)
                </label>
                <input
                  type="password"
                  value={ampPassword}
                  onChange={(e) => setAmpPassword(e.target.value)}
                  placeholder="Masukkan PIN / kata sandi pribadi operator"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  required
                />
              </div>
            )}
          </div>

          {ampError && <p className="text-xs text-red-600">{ampError}</p>}
          {ampSuccess && <p className="text-xs text-emerald-700 font-medium">{ampSuccess}</p>}

          <div className="flex justify-end">
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {ampRequiresPin ? 'Verifikasi PIN & Simpan Amprah' : 'Simpan Amprah ke Cloud'}
            </button>
          </div>
        </form>

        {/* Form Hibah Kemendagri */}
        <form
          onSubmit={handleGrantSubmit}
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-start gap-3">
            <div className="p-2 bg-slate-100 rounded-lg text-slate-700 shrink-0">
              <PackagePlus className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Catat Stok Masuk / Hibah Kemendagri (Ruang Khusus)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Khusus Petugas Pengelola Ruang Khusus Blangko (memerlukan kata sandi Petugas)
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Tanggal Diterima
              </label>
              <input
                type="date"
                value={grantTanggal}
                onChange={(e) => setGrantTanggal(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Jumlah Keping Diterima
              </label>
              <input
                type="number"
                min={1}
                value={grantJumlah}
                onChange={(e) => setGrantJumlah(e.target.value)}
                placeholder="20000"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                required
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Sumber Blangko / Hibah
              </label>
              <input
                type="text"
                value={grantSumber}
                onChange={(e) => setGrantSumber(e.target.value)}
                placeholder="Hibah Ditjen Dukcapil Kemendagri RI"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                No. Berita Acara (Opsional)
              </label>
              <input
                type="text"
                value={grantBA}
                onChange={(e) => setGrantBA(e.target.value)}
                placeholder="470/.../BA-BLG"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Catatan (Opsional)
              </label>
              <input
                type="text"
                value={grantCatatan}
                onChange={(e) => setGrantCatatan(e.target.value)}
                placeholder="Disimpan di lemari/ruang khusus"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            {grantRequiresPin && (
              <div className="sm:col-span-2 pt-2 border-t border-slate-100">
                <label className="block text-xs font-medium text-slate-800 mb-1">
                  PIN Verifikasi Petugas Ruang Khusus Blangko (Wajib)
                </label>
                <input
                  type="password"
                  value={grantPassword}
                  onChange={(e) => setGrantPassword(e.target.value)}
                  placeholder="Masukkan PIN Petugas Ruang Khusus / Admin"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  required
                />
              </div>
            )}
          </div>

          {!canManageGrants && (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
              Akun Google Anda berperan sebagai <strong>Operator Cetak</strong>. Pencatatan stok Hibah masuk hanya dibuka untuk akun <strong>Petugas Ruang Khusus</strong> atau <strong>Admin</strong>.
            </p>
          )}
          {grantError && <p className="text-xs text-red-600">{grantError}</p>}
          {grantSuccess && <p className="text-xs text-emerald-700 font-medium">{grantSuccess}</p>}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={!canManageGrants}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-40 transition-colors cursor-pointer"
            >
              {grantRequiresPin ? 'Verifikasi PIN & Simpan Hibah' : 'Simpan Hibah ke Cloud'}
            </button>
          </div>
        </form>
      </div>

      {/* Inline Delete Verification Prompt */}
      {pendingDelete && (
        <form
          onSubmit={handleConfirmDelete}
          className="bg-amber-50 border border-amber-300 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="text-xs text-amber-950">
            <div className="font-semibold">
              Konfirmasi Hapus{' '}
              {pendingDelete.type === 'amprah'
                ? `Riwayat Amprah (${pendingDelete.item.operatorNama}, ${formatAngka(pendingDelete.item.jumlah)} keping)`
                : `Riwayat Hibah (${pendingDelete.item.sumber}, ${formatAngka(pendingDelete.item.jumlah)} keping)`}
            </div>
            <div className="text-amber-800 mt-0.5">
              {pendingDeleteRequiresPin
                ? pendingDelete.type === 'amprah'
                  ? `Masukkan PIN pribadi ${pendingDelete.item.operatorNama} atau PIN Admin.`
                  : 'Masukkan PIN Petugas Ruang Khusus Blangko atau PIN Admin.'
                : 'Data akan dihapus permanen dari Cloud Database untuk semua perangkat.'}
            </div>
            {deleteError && (
              <div className="text-red-700 font-medium mt-1">{deleteError}</div>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {pendingDeleteRequiresPin && (
              <input
                type="password"
                value={deletePass}
                onChange={(e) => setDeletePass(e.target.value)}
                placeholder="PIN verifikasi"
                autoFocus
                className="px-3 py-1.5 text-xs border border-amber-300 bg-white rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                required
              />
            )}
            <button
              type="submit"
              className="px-3.5 py-1.5 text-xs font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 cursor-pointer"
            >
              Hapus
            </button>
            <button
              type="button"
              onClick={() => {
                setPendingDelete(null);
                setDeletePass('');
                setDeleteError('');
              }}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Batal
            </button>
          </div>
        </form>
      )}

      {/* History Tables Side by Side */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Riwayat Amprah */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h4 className="text-sm font-semibold text-slate-900">
              Riwayat Pengambilan Blangko (Amprah)
            </h4>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {amprahList.length} transaksi
            </span>
          </div>
          <div className="overflow-x-auto max-h-80">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-4">Tanggal</th>
                  <th className="py-2.5 px-4">Operator</th>
                  <th className="py-2.5 px-4 text-right">Jumlah</th>
                  <th className="py-2.5 px-3 text-center">Hapus</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {amprahList.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-500">
                      Belum ada riwayat pengambilan blangko.
                    </td>
                  </tr>
                ) : (
                  [...amprahList]
                    .sort((a, b) => b.tanggal.localeCompare(a.tanggal))
                    .map((a) => (
                      <tr key={a.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 whitespace-nowrap text-slate-700">
                          {formatTanggalID(a.tanggal)}
                        </td>
                        <td className="py-2.5 px-4">
                          <div className="font-medium text-slate-900">{a.operatorNama}</div>
                          {a.catatan && (
                            <div className="text-[11px] text-slate-500">{a.catatan}</div>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                          {formatAngka(a.jumlah)}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <button
                            type="button"
                            onClick={() => {
                              setPendingDelete({ type: 'amprah', item: a });
                              setDeletePass('');
                              setDeleteError('');
                            }}
                            aria-label={`Hapus amprah ${a.operatorNama}`}
                            className="p-1 text-slate-400 hover:text-red-600 rounded hover:bg-red-50 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Riwayat Hibah Masuk */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h4 className="text-sm font-semibold text-slate-900">
              Riwayat Penerimaan Hibah / Stok Ruang Khusus
            </h4>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {grants.length} transaksi
            </span>
          </div>
          <div className="overflow-x-auto max-h-80">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-4">Tanggal</th>
                  <th className="py-2.5 px-4">Sumber &amp; No. BA</th>
                  <th className="py-2.5 px-4 text-right">Jumlah</th>
                  <th className="py-2.5 px-3 text-center">Hapus</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {grants.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-500">
                      Belum ada catatan stok hibah masuk.
                    </td>
                  </tr>
                ) : (
                  [...grants]
                    .sort((a, b) => b.tanggal.localeCompare(a.tanggal))
                    .map((g) => (
                      <tr key={g.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 whitespace-nowrap text-slate-700">
                          {formatTanggalID(g.tanggal)}
                        </td>
                        <td className="py-2.5 px-4">
                          <div className="font-medium text-slate-900">{g.sumber}</div>
                          {g.nomorBeritaAcara && (
                            <div className="text-[11px] font-mono text-slate-500">
                              BA: {g.nomorBeritaAcara}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700 whitespace-nowrap">
                          +{formatAngka(g.jumlah)}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          {canManageGrants ? (
                            <button
                              type="button"
                              onClick={() => {
                                setPendingDelete({ type: 'grant', item: g });
                                setDeletePass('');
                                setDeleteError('');
                              }}
                              aria-label={`Hapus hibah ${g.sumber}`}
                              className="p-1 text-slate-400 hover:text-red-600 rounded hover:bg-red-50 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            <span className="text-slate-300">—</span>
                          )}
                        </td>
                      </tr>
                    ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
