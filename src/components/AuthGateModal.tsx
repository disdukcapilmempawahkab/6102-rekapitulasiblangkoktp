import React, { useState } from 'react';
import { Copy, Download, KeyRound, Lock, ShieldCheck, X } from 'lucide-react';
import { AccessRole, SecurityConfig } from '../types/ktp';
import {
  generateRecoveryCode,
  hashPassword,
  normalizeRecoveryCode,
  verifyPassword,
} from '../utils/security';

interface AuthGateModalProps {
  isOpen: boolean;
  onClose: () => void;
  securityConfig: SecurityConfig;
  onSetupInitialPasswords: (newConfig: SecurityConfig) => void;
  onUnlockSuccess: (role: AccessRole) => void;
}

export const AuthGateModal: React.FC<AuthGateModalProps> = ({
  isOpen,
  onClose,
  securityConfig,
  onSetupInitialPasswords,
  onUnlockSuccess,
}) => {
  const needsInitialSetup = !securityConfig.adminCredential;

  // Initial setup states
  const [adminPass, setAdminPass] = useState('');
  const [adminConfirm, setAdminConfirm] = useState('');
  const [gudangPass, setGudangPass] = useState('');
  const [gudangConfirm, setGudangConfirm] = useState('');

  // Login & Recovery states
  const [loginPass, setLoginPass] = useState('');
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [recoveryInput, setRecoveryInput] = useState('');
  const [resetAdminPass, setResetAdminPass] = useState('');
  const [resetGudangPass, setResetGudangPass] = useState('');

  // One-time display of generated recovery code
  const [generatedRecoveryCode, setGeneratedRecoveryCode] = useState<string | null>(
    null
  );
  const [copied, setCopied] = useState(false);

  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (!isOpen) return null;

  const downloadRecoveryTxt = (code: string) => {
    const content = [
      'KODE PEMULIHAN DARURAT — SISTEM REKAP BLANGKO KTP-EL',
      'Dinas Kependudukan dan Pencatatan Sipil Kabupaten Mempawah',
      '================================================================',
      `Kode Pemulihan : ${code}`,
      `Dibuat pada    : ${new Date().toLocaleString('id-ID')}`,
      '',
      'Simpan file ini di tempat aman (arsip Admin).',
      'Gunakan kode di atas pada menu "Akses Petugas -> Lupa kata sandi?"',
      'apabila lupa kata sandi Admin maupun Petugas Ruang Khusus.',
    ].join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Kode_Pemulihan_Blangko_KTPel_Mempawah.txt';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard blocked in restricted context; user can use Unduh (.txt)
    }
  };

  const handleInitialSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (adminPass.length < 6) {
      setError('Kata sandi Admin minimal 6 karakter.');
      return;
    }
    if (adminPass !== adminConfirm) {
      setError('Konfirmasi kata sandi Admin tidak cocok.');
      return;
    }
    if (gudangPass.length < 6) {
      setError('Kata sandi Petugas Ruang Khusus Blangko minimal 6 karakter.');
      return;
    }
    if (gudangPass !== gudangConfirm) {
      setError('Konfirmasi kata sandi Petugas Ruang Khusus tidak cocok.');
      return;
    }

    setBusy(true);
    setError('');
    const recoveryCode = generateRecoveryCode();
    const [adminCred, gudangCred, recoveryCred] = await Promise.all([
      hashPassword(adminPass),
      hashPassword(gudangPass),
      hashPassword(normalizeRecoveryCode(recoveryCode)),
    ]);
    setBusy(false);

    onSetupInitialPasswords({
      ...securityConfig,
      adminCredential: adminCred,
      petugasGudangCredential: gudangCred,
      recoveryCredential: recoveryCred,
    });
    setAdminPass('');
    setAdminConfirm('');
    setGudangPass('');
    setGudangConfirm('');
    setGeneratedRecoveryCode(recoveryCode);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loginPass) {
      setError('Masukkan kata sandi terlebih dahulu.');
      return;
    }
    setBusy(true);
    setError('');

    const isAdmin = await verifyPassword(loginPass, securityConfig.adminCredential);
    if (isAdmin) {
      setBusy(false);
      setLoginPass('');
      onUnlockSuccess('admin');
      return;
    }

    const isGudang = await verifyPassword(
      loginPass,
      securityConfig.petugasGudangCredential
    );
    if (isGudang) {
      setBusy(false);
      setLoginPass('');
      onUnlockSuccess('petugas_gudang');
      return;
    }

    setBusy(false);
    setError('Kata sandi salah. Periksa kembali kata sandi Admin atau Petugas Ruang Blangko.');
  };

  const handleRecoveryReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!securityConfig.recoveryCredential) {
      setError(
        'Kode pemulihan belum tersedia pada konfigurasi ini. Jika lupa kata sandi Admin, pulihkan dari cadangan JSON setelah mereset data situs browser.'
      );
      return;
    }
    if (resetAdminPass.length < 6) {
      setError('Kata sandi Admin baru minimal 6 karakter.');
      return;
    }
    if (resetGudangPass.length < 6) {
      setError('Kata sandi Petugas Ruang Khusus baru minimal 6 karakter.');
      return;
    }

    setBusy(true);
    const normalizedInput = normalizeRecoveryCode(recoveryInput);
    const valid = await verifyPassword(
      normalizedInput,
      securityConfig.recoveryCredential
    );
    if (!valid) {
      setBusy(false);
      setError('Kode pemulihan darurat tidak cocok. Pastikan formatnya benar (MEMP-XXXX-XXXX-XXXX).');
      return;
    }

    const nextRecoveryCode = generateRecoveryCode();
    const [nextAdminCred, nextGudangCred, nextRecoveryCred] = await Promise.all([
      hashPassword(resetAdminPass),
      hashPassword(resetGudangPass),
      hashPassword(normalizeRecoveryCode(nextRecoveryCode)),
    ]);
    setBusy(false);

    onSetupInitialPasswords({
      ...securityConfig,
      adminCredential: nextAdminCred,
      petugasGudangCredential: nextGudangCred,
      recoveryCredential: nextRecoveryCred,
    });
    setRecoveryInput('');
    setResetAdminPass('');
    setResetGudangPass('');
    setRecoveryMode(false);
    setGeneratedRecoveryCode(nextRecoveryCode);
  };

  const handleContinueAfterRecoveryDisplay = () => {
    setGeneratedRecoveryCode(null);
    onUnlockSuccess('admin');
  };

  const handleClose = () => {
    setError('');
    setRecoveryMode(false);
    setGeneratedRecoveryCode(null);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            {generatedRecoveryCode || needsInitialSetup ? (
              <ShieldCheck className="w-5 h-5 text-blue-700" />
            ) : recoveryMode ? (
              <KeyRound className="w-5 h-5 text-amber-700" />
            ) : (
              <Lock className="w-5 h-5 text-slate-800" />
            )}
            <h2 id="auth-modal-title" className="text-base font-semibold text-slate-900">
              {generatedRecoveryCode
                ? 'Simpan Kode Pemulihan Darurat'
                : needsInitialSetup
                ? 'Aktivasi Sandi Pengamanan Sistem'
                : recoveryMode
                ? 'Reset Kata Sandi via Kode Pemulihan'
                : 'Masuk Akses Petugas / Admin'}
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Tutup dialog"
            className="p-1 text-slate-400 hover:text-slate-700 rounded-md cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* One-time recovery code display */}
        {generatedRecoveryCode ? (
          <div className="p-5 space-y-4">
            <p className="text-xs text-slate-600 leading-relaxed">
              Sandi berhasil diaktifkan. Simpan <strong>Kode Pemulihan Darurat</strong> di bawah ini di tempat aman—kode ini dipakai untuk mereset kata sandi apabila Admin atau Petugas lupa sandi tanpa menghapus data laporan.
            </p>

            <div className="p-3.5 bg-slate-900 text-white rounded-lg text-center font-mono text-base font-semibold tracking-wider select-all">
              {generatedRecoveryCode}
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleCopyCode(generatedRecoveryCode)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{copied ? 'Tersalin' : 'Salin Kode'}</span>
              </button>
              <button
                type="button"
                onClick={() => downloadRecoveryTxt(generatedRecoveryCode)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Unduh (.txt)</span>
              </button>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={handleContinueAfterRecoveryDisplay}
                className="w-full px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer"
              >
                Saya Sudah Menyimpan Kode — Masuk Admin
              </button>
            </div>
          </div>
        ) : needsInitialSetup ? (
          <form onSubmit={handleInitialSetup} className="p-5 space-y-4">
            <p className="text-xs text-slate-600 leading-relaxed">
              Buat kata sandi terenkripsi (PBKDF2-SHA256) sebelum membuka menu{' '}
              <strong>Stok &amp; Meja</strong> dan <strong>Sumber Data</strong>. Tampilan publik
              untuk Kepala Dinas hanya akan menampilkan Ringkasan dan Rekap Laporan.
            </p>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Kata Sandi Admin (Akses Sumber Data &amp; Kelola Operator)
                </label>
                <input
                  type="password"
                  value={adminPass}
                  onChange={(e) => setAdminPass(e.target.value)}
                  placeholder="Minimal 6 karakter"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Ulangi Kata Sandi Admin
                </label>
                <input
                  type="password"
                  value={adminConfirm}
                  onChange={(e) => setAdminConfirm(e.target.value)}
                  placeholder="Ketik ulang kata sandi Admin"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  required
                />
              </div>
              <div className="pt-2 border-t border-slate-100">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Kata Sandi Petugas Ruang Khusus Blangko (Khusus Stok Hibah)
                </label>
                <input
                  type="password"
                  value={gudangPass}
                  onChange={(e) => setGudangPass(e.target.value)}
                  placeholder="Minimal 6 karakter (bedakan dari Admin)"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Ulangi Kata Sandi Petugas Ruang Khusus
                </label>
                <input
                  type="password"
                  value={gudangConfirm}
                  onChange={(e) => setGudangConfirm(e.target.value)}
                  placeholder="Ketik ulang kata sandi Petugas"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  required
                />
              </div>
            </div>

            {error && <p className="text-xs text-red-600">{error}</p>}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={handleClose}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
              >
                {busy ? 'Mengenkripsi...' : 'Simpan Sandi & Lanjut'}
              </button>
            </div>
          </form>
        ) : recoveryMode ? (
          <form onSubmit={handleRecoveryReset} className="p-5 space-y-4">
            <p className="text-xs text-slate-600 leading-relaxed">
              Masukkan <strong>Kode Pemulihan Darurat</strong> untuk mengatur ulang Kata Sandi Admin dan Petugas Ruang Khusus tanpa menghapus data laporan.
            </p>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Kode Pemulihan Darurat
                </label>
                <input
                  type="text"
                  value={recoveryInput}
                  onChange={(e) => setRecoveryInput(e.target.value)}
                  placeholder="MEMP-XXXX-XXXX-XXXX"
                  className="w-full px-3 py-2 text-sm font-mono uppercase border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Kata Sandi Admin Baru
                </label>
                <input
                  type="password"
                  value={resetAdminPass}
                  onChange={(e) => setResetAdminPass(e.target.value)}
                  placeholder="Minimal 6 karakter"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Kata Sandi Petugas Ruang Khusus Baru
                </label>
                <input
                  type="password"
                  value={resetGudangPass}
                  onChange={(e) => setResetGudangPass(e.target.value)}
                  placeholder="Minimal 6 karakter"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  required
                />
              </div>
            </div>

            {error && <p className="text-xs text-red-600">{error}</p>}

            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setRecoveryMode(false);
                  setError('');
                }}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Kembali ke Login
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-xs font-medium text-white bg-amber-700 rounded-lg hover:bg-amber-800 disabled:opacity-60 cursor-pointer"
              >
                {busy ? 'Mereset...' : 'Reset Kata Sandi'}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleLogin} className="p-5 space-y-4">
            <p className="text-xs text-slate-600 leading-relaxed">
              Masukkan <strong>Kata Sandi Admin</strong> untuk mengakses Sumber Data &amp; Stok,
              atau <strong>Kata Sandi Petugas Ruang Blangko</strong> untuk membuka menu Stok &amp; Meja.
            </p>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Kata Sandi
              </label>
              <input
                type="password"
                value={loginPass}
                onChange={(e) => setLoginPass(e.target.value)}
                placeholder="Masukkan kata sandi terenkripsi"
                autoFocus
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                required
              />
            </div>

            {error && <p className="text-xs text-red-600">{error}</p>}

            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setRecoveryMode(true);
                  setError('');
                }}
                className="text-xs text-blue-700 hover:underline cursor-pointer"
              >
                Lupa kata sandi?
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
                >
                  {busy ? 'Memverifikasi...' : 'Buka Akses'}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
