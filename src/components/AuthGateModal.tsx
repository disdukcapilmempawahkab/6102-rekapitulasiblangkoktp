import React, { useState } from 'react';
import { User, signInWithPopup, signOut } from 'firebase/auth';
import { AlertCircle, LogOut, ShieldCheck, UserCheck, X } from 'lucide-react';
import { auth, BOOTSTRAP_ADMIN_EMAIL, googleProvider } from '../firebase';
import { AccessRole } from '../types/ktp';

interface AuthGateModalProps {
  isOpen: boolean;
  onClose: () => void;
  firebaseUser: User | null;
  accessRole: AccessRole;
  staffOperatorNama: string;
  unregisteredEmail: string | null;
  roleLoading: boolean;
}

const ROLE_LABELS: Record<AccessRole, string> = {
  admin: 'Admin Pengelola',
  petugas_gudang: 'Petugas Ruang Khusus Blangko',
  operator: 'Operator Cetak',
  publik: 'Mode Publik (Hanya Baca)',
};

export const AuthGateModal: React.FC<AuthGateModalProps> = ({
  isOpen,
  onClose,
  firebaseUser,
  accessRole,
  staffOperatorNama,
  unregisteredEmail,
  roleLoading,
}) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const handleGoogleSignIn = async () => {
    setBusy(true);
    setError('');
    try {
      await signInWithPopup(auth, googleProvider);
      onClose();
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user') {
        setError('Jendela login Google ditutup sebelum selesai.');
      } else if (code === 'auth/popup-blocked') {
        setError('Pop-up login diblokir browser. Izinkan pop-up untuk situs ini lalu coba lagi.');
      } else {
        setError(
          err instanceof Error
            ? err.message
            : 'Gagal masuk dengan akun Google. Coba lagi.'
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    setBusy(true);
    setError('');
    try {
      await signOut(auth);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal keluar dari sesi Google.'
      );
    } finally {
      setBusy(false);
    }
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
            <ShieldCheck className="w-5 h-5 text-blue-700" />
            <h2 id="auth-modal-title" className="text-base font-semibold text-slate-900">
              Akses Petugas &amp; Admin (Cloud Real-Time)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog"
            className="p-1 text-slate-400 hover:text-slate-700 rounded-md cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-xs text-slate-600 leading-relaxed">
            Kepala Dinas dan pimpinan dapat langsung memantau <strong>Ringkasan</strong>,{' '}
            <strong>Rekap Laporan</strong>, dan mengunduh <strong>PDF</strong> secara real-time tanpa login. Masuk dengan akun Google resmi diperlukan untuk mengubah stok hibah, amprah meja, atau menyinkronkan spreadsheet.
          </p>

          {firebaseUser ? (
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                <UserCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                <span className="truncate">{firebaseUser.email}</span>
              </div>
              <div className="text-xs text-slate-600">
                Status Peran:{' '}
                <strong className="text-slate-900">
                  {roleLoading ? 'Memeriksa akses...' : ROLE_LABELS[accessRole]}
                </strong>
                {staffOperatorNama && (
                  <span className="text-slate-500"> ({staffOperatorNama})</span>
                )}
              </div>

              {unregisteredEmail && !roleLoading && (
                <div className="mt-2 p-2.5 bg-amber-50 border border-amber-200 rounded-md flex items-start gap-2 text-[11px] text-amber-900">
                  <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <span>
                    Email <strong>{unregisteredEmail}</strong> belum terdaftar pada daftar tim Disdukcapil Mempawah. Minta Admin ({BOOTSTRAP_ADMIN_EMAIL}) menambahkan Gmail Anda di menu <strong>Sumber Data → Keamanan &amp; Akses Tim</strong>.
                  </span>
                </div>
              )}
            </div>
          ) : (
            <div className="p-3.5 bg-blue-50/70 border border-blue-200 rounded-lg text-xs text-blue-950 space-y-1">
              <div className="font-semibold">Akun yang Diizinkan Mengubah Data:</div>
              <ul className="list-disc list-inside space-y-0.5 text-blue-900">
                <li>
                  Admin Utama: <span className="font-mono">{BOOTSTRAP_ADMIN_EMAIL}</span>
                </li>
                <li>Akun Gmail Petugas Ruang Khusus &amp; Operator yang didaftarkan Admin</li>
              </ul>
            </div>
          )}

          {error && (
            <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
              {error}
            </div>
          )}

          <div className="flex flex-col gap-2 pt-1">
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={busy}
              className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors cursor-pointer"
            >
              <span>
                {busy
                  ? 'Menghubungkan Google...'
                  : firebaseUser
                  ? 'Ganti Akun Google'
                  : 'Masuk dengan Google'}
              </span>
            </button>

            {firebaseUser && (
              <button
                type="button"
                onClick={handleSignOut}
                disabled={busy}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 disabled:opacity-60 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Keluar &amp; Kembali ke Mode Publik</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
