import React, { useState } from 'react';
import {
  KeyRound,
  ShieldCheck,
  Trash2,
  UserPlus,
  History,
  Download,
  Users,
  CheckCircle2,
} from 'lucide-react';
import { BOOTSTRAP_ADMIN_EMAIL } from '../firebase';
import {
  AuditLogEntry,
  SecurityConfig,
  StaffInvite,
  StaffRole,
} from '../types/ktp';
import { normalizeOperatorKey } from '../utils/calculations';
import {
  generateRecoveryCode,
  hashPassword,
  normalizeRecoveryCode,
} from '../utils/security';

interface SecuritySettingsPanelProps {
  securityConfig: SecurityConfig;
  knownOperators: string[];
  auditLogs: AuditLogEntry[];
  staffInvites: StaffInvite[];
  onSaveStaffInvite: (
    invite: Omit<StaffInvite, 'emailKey' | 'updatedAt'>
  ) => Promise<void>;
  onDeleteStaffInvite: (emailKey: string, email: string) => Promise<void>;
  onUpdateSecurityConfig: (next: SecurityConfig) => Promise<void> | void;
  onAddAuditLog: (
    actor: string,
    role: AuditLogEntry['role'],
    action: string,
    detail: string
  ) => void;
}

const ROLE_BADGE_LABEL: Record<StaffRole, string> = {
  admin: 'Admin Pengelola',
  petugas_gudang: 'Petugas Ruang Khusus',
  operator: 'Operator Cetak',
};

export const SecuritySettingsPanel: React.FC<SecuritySettingsPanelProps> = ({
  securityConfig,
  knownOperators,
  auditLogs,
  staffInvites,
  onSaveStaffInvite,
  onDeleteStaffInvite,
  onUpdateSecurityConfig,
  onAddAuditLog,
}) => {
  // Team Google Accounts (Cloud RBAC)
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] = useState<StaffRole>('operator');
  const [inviteOperatorNama, setInviteOperatorNama] = useState('');
  const [inviteSaving, setInviteSaving] = useState(false);
  const [inviteFeedback, setInviteFeedback] = useState('');

  // Optional Desk PINs
  const [newAdminPass, setNewAdminPass] = useState('');
  const [newGudangPass, setNewGudangPass] = useState('');
  const [roleFeedback, setRoleFeedback] = useState('');

  const [opNameInput, setOpNameInput] = useState('');
  const [opPassInput, setOpPassInput] = useState('');
  const [opFeedback, setOpFeedback] = useState('');
  const [freshRecoveryCode, setFreshRecoveryCode] = useState<string | null>(
    null
  );

  const handleSaveInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = inviteEmail.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setInviteFeedback('Masukkan alamat Gmail / Google yang valid.');
      return;
    }
    if (cleanEmail === BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) {
      setInviteFeedback(
        `${BOOTSTRAP_ADMIN_EMAIL} sudah otomatis menjadi Admin Utama sistem.`
      );
      return;
    }
    if (inviteRole === 'operator' && !inviteOperatorNama.trim()) {
      setInviteFeedback(
        'Untuk peran Operator Cetak, isi Nama Operator sesuai kolom Operator Cetak di Google Form.'
      );
      return;
    }

    setInviteSaving(true);
    setInviteFeedback('');
    try {
      await onSaveStaffInvite({
        email: cleanEmail,
        displayName: inviteName.trim() || inviteOperatorNama.trim() || cleanEmail,
        role: inviteRole,
        operatorNama:
          inviteRole === 'operator'
            ? inviteOperatorNama.trim().replace(/\s+/g, ' ')
            : '',
        active: true,
      });
      setInviteEmail('');
      setInviteName('');
      setInviteOperatorNama('');
      setInviteFeedback(
        `Akun Google ${cleanEmail} (${ROLE_BADGE_LABEL[inviteRole]}) berhasil disimpan dan langsung aktif di semua perangkat.`
      );
    } finally {
      setInviteSaving(false);
    }
  };

  const handleToggleInviteActive = async (item: StaffInvite) => {
    await onSaveStaffInvite({
      email: item.email,
      displayName: item.displayName,
      role: item.role,
      operatorNama: item.operatorNama,
      active: !item.active,
    });
  };

  const handleRegenerateRecovery = async () => {
    const code = generateRecoveryCode();
    const cred = await hashPassword(normalizeRecoveryCode(code));
    await onUpdateSecurityConfig({ ...securityConfig, recoveryCredential: cred });
    onAddAuditLog(
      'Admin',
      'Admin',
      'Perbarui Kode Pemulihan',
      'Kode pemulihan darurat baru dibuat'
    );
    setFreshRecoveryCode(code);
  };

  const handleDownloadRecoveryTxt = (code: string) => {
    const content = [
      'KODE PEMULIHAN DARURAT — SISTEM REKAP BLANGKO KTP-EL',
      'Dinas Kependudukan dan Pencatatan Sipil Kabupaten Mempawah',
      '================================================================',
      `Kode Pemulihan : ${code}`,
      `Dibuat pada    : ${new Date().toLocaleString('id-ID')}`,
      '',
      'Simpan file ini di tempat aman (arsip Admin).',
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

  const handleUpdateAdminPass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newAdminPass.length < 6) {
      setRoleFeedback('Kata sandi/PIN verifikasi Admin minimal 6 karakter.');
      return;
    }
    const cred = await hashPassword(newAdminPass);
    await onUpdateSecurityConfig({ ...securityConfig, adminCredential: cred });
    onAddAuditLog(
      'Admin',
      'Admin',
      'Ubah Sandi Verifikasi Admin',
      'PIN verifikasi Admin diperbarui'
    );
    setNewAdminPass('');
    setRoleFeedback('PIN verifikasi Admin berhasil diperbarui dan tersinkron ke cloud.');
  };

  const handleUpdateGudangPass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newGudangPass.length < 6) {
      setRoleFeedback('Kata sandi Petugas Ruang Khusus minimal 6 karakter.');
      return;
    }
    const cred = await hashPassword(newGudangPass);
    await onUpdateSecurityConfig({
      ...securityConfig,
      petugasGudangCredential: cred,
    });
    onAddAuditLog(
      'Admin',
      'Admin',
      'Ubah Sandi Petugas Gudang',
      'PIN verifikasi Petugas Ruang Khusus Blangko diperbarui'
    );
    setNewGudangPass('');
    setRoleFeedback(
      'PIN verifikasi Petugas Ruang Khusus berhasil diperbarui dan tersinkron ke cloud.'
    );
  };

  const handleSetOperatorCredential = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = opNameInput.trim().replace(/\s+/g, ' ');
    if (!cleanName) {
      setOpFeedback('Pilih atau ketik nama operator terlebih dahulu.');
      return;
    }
    if (opPassInput.length < 4) {
      setOpFeedback('PIN/Kata sandi operator minimal 4 karakter.');
      return;
    }

    const opKey = normalizeOperatorKey(cleanName);
    const cred = await hashPassword(opPassInput);
    const filtered = securityConfig.operatorCredentials.filter(
      (c) => c.operatorKey !== opKey
    );
    await onUpdateSecurityConfig({
      ...securityConfig,
      operatorCredentials: [
        ...filtered,
        { operatorKey: opKey, operatorNama: cleanName, credential: cred },
      ].sort((a, b) => a.operatorNama.localeCompare(b.operatorNama)),
    });
    onAddAuditLog(
      'Admin',
      'Admin',
      'Atur Sandi Operator',
      `PIN verifikasi amprah diatur untuk ${cleanName}`
    );
    setOpNameInput('');
    setOpPassInput('');
    setOpFeedback(
      `PIN terenkripsi untuk operator ${cleanName} berhasil disimpan di cloud.`
    );
  };

  const handleDeleteOperatorCredential = async (
    operatorKey: string,
    operatorNama: string
  ) => {
    await onUpdateSecurityConfig({
      ...securityConfig,
      operatorCredentials: securityConfig.operatorCredentials.filter(
        (c) => c.operatorKey !== operatorKey
      ),
    });
    onAddAuditLog(
      'Admin',
      'Admin',
      'Hapus Sandi Operator',
      `PIN verifikasi amprah dihapus untuk ${operatorNama}`
    );
  };

  return (
    <div className="space-y-6">
      {/* 1. Team Google Account Allowlist (Cloud Sync RBAC) */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
        <div className="flex items-start gap-3">
          <div className="p-2 bg-blue-50 text-blue-700 rounded-lg shrink-0">
            <Users className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Kelola Akun Google Tim (Admin, Petugas Ruang Khusus &amp; Operator)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Daftarkan alamat Gmail tim agar dapat masuk dari perangkat mana pun dan melakukan perubahan data sesuai perannya secara real-time.
            </p>
          </div>
        </div>

        {/* Bootstrapped Primary Admin */}
        <div className="p-3.5 bg-emerald-50/70 border border-emerald-200 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-emerald-950">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>
              Admin Utama Sistem: <strong className="font-mono">{BOOTSTRAP_ADMIN_EMAIL}</strong>
            </span>
          </div>
          <span className="font-medium text-emerald-800">Aktif Permanen</span>
        </div>

        <form onSubmit={handleSaveInviteSubmit} className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-4">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Alamat Email Google (Gmail)
            </label>
            <input
              type="email"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="nama.petugas@gmail.com"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              required
            />
          </div>
          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Nama Tampilan
            </label>
            <input
              type="text"
              value={inviteName}
              onChange={(e) => setInviteName(e.target.value)}
              placeholder="Misal: Rizky Pratama"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Peran Akses
            </label>
            <select
              value={inviteRole}
              onChange={(e) => setInviteRole(e.target.value as StaffRole)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="operator">Operator Cetak</option>
              <option value="petugas_gudang">Petugas Ruang Khusus</option>
              <option value="admin">Admin Pengelola</option>
            </select>
          </div>
          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Nama Operator {inviteRole === 'operator' ? '(Wajib)' : '(Opsional)'}
            </label>
            <input
              type="text"
              list="known-ops-invite"
              value={inviteOperatorNama}
              onChange={(e) => setInviteOperatorNama(e.target.value)}
              disabled={inviteRole !== 'operator'}
              placeholder={
                inviteRole === 'operator'
                  ? 'Sesuai Operator Cetak'
                  : 'Hanya untuk Operator'
              }
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg disabled:bg-slate-100"
            />
            <datalist id="known-ops-invite">
              {knownOperators.map((op) => (
                <option key={op} value={op} />
              ))}
            </datalist>
          </div>
          <div className="md:col-span-12 flex flex-wrap items-center justify-between gap-2">
            {inviteFeedback ? (
              <span className="text-xs text-emerald-700 font-medium">
                {inviteFeedback}
              </span>
            ) : (
              <span className="text-[11px] text-slate-500">
                Kepala Dinas tidak perlu didaftarkan jika hanya memantau laporan (Mode Publik otomatis sinkron real-time).
              </span>
            )}
            <button
              type="submit"
              disabled={inviteSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>{inviteSaving ? 'Menyimpan...' : 'Daftarkan Akun Tim'}</span>
            </button>
          </div>
        </form>

        <div className="overflow-x-auto border border-slate-200 rounded-lg">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-4">Email Google</th>
                <th className="py-2.5 px-4">Nama / Operator</th>
                <th className="py-2.5 px-4">Peran</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {staffInvites.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-500">
                    Belum ada akun Google tambahan yang didaftarkan. Tambahkan Gmail Petugas Ruang Khusus atau Operator di atas.
                  </td>
                </tr>
              ) : (
                staffInvites.map((inv) => (
                  <tr key={inv.emailKey} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono text-slate-900">
                      {inv.email}
                    </td>
                    <td className="py-2.5 px-4 text-slate-800">
                      <div className="font-medium">{inv.displayName}</div>
                      {inv.operatorNama && (
                        <div className="text-[11px] text-slate-500">
                          Operator: {inv.operatorNama}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-slate-700">
                      {ROLE_BADGE_LABEL[inv.role]}
                    </td>
                    <td className="py-2.5 px-4">
                      <button
                        type="button"
                        onClick={() => handleToggleInviteActive(inv)}
                        className={`text-xs font-medium hover:underline cursor-pointer ${
                          inv.active ? 'text-emerald-700' : 'text-slate-400'
                        }`}
                      >
                        {inv.active ? 'Aktif' : 'Nonaktif'}
                      </button>
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onDeleteStaffInvite(inv.emailKey, inv.email)}
                        aria-label={`Hapus akses ${inv.email}`}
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

      {/* 2. Optional Secondary Counter PIN Verification */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
        <div className="flex items-start gap-3">
          <div className="p-2 bg-slate-100 text-slate-800 rounded-lg shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Lapisan PIN Tambahan Meja Bersama (Opsional, Tersinkron Cloud)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Selain autentikasi Google, Anda dapat mengatur PIN terenkripsi (PBKDF2-SHA256) untuk verifikasi tambahan saat pencatatan Hibah atau Amprah pada komputer loket bersama.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <form
            onSubmit={handleUpdateAdminPass}
            className="p-4 border border-slate-200 rounded-lg space-y-3 bg-slate-50/50"
          >
            <div className="text-xs font-semibold text-slate-900">
              1. PIN Verifikasi Admin (Opsional)
            </div>
            <div className="flex gap-2">
              <input
                type="password"
                value={newAdminPass}
                onChange={(e) => setNewAdminPass(e.target.value)}
                placeholder="Sandi Admin baru (min 6 karakter)"
                className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              />
              <button
                type="submit"
                className="px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap cursor-pointer"
              >
                Perbarui
              </button>
            </div>
            {securityConfig.adminCredential && (
              <div className="text-[11px] text-slate-500">
                Terakhir diperbarui: {securityConfig.adminCredential.updatedAt}
              </div>
            )}
          </form>

          <form
            onSubmit={handleUpdateGudangPass}
            className="p-4 border border-slate-200 rounded-lg space-y-3 bg-slate-50/50"
          >
            <div className="text-xs font-semibold text-slate-900">
              2. PIN Verifikasi Petugas Ruang Blangko (Khusus Stok Hibah)
            </div>
            <div className="flex gap-2">
              <input
                type="password"
                value={newGudangPass}
                onChange={(e) => setNewGudangPass(e.target.value)}
                placeholder="Sandi Petugas baru (min 6 karakter)"
                className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              />
              <button
                type="submit"
                className="px-3.5 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 whitespace-nowrap cursor-pointer"
              >
                Perbarui
              </button>
            </div>
            {securityConfig.petugasGudangCredential && (
              <div className="text-[11px] text-slate-500">
                Terakhir diperbarui: {securityConfig.petugasGudangCredential.updatedAt}
              </div>
            )}
          </form>
        </div>

        {roleFeedback && (
          <p className="text-xs text-emerald-700 font-medium">{roleFeedback}</p>
        )}

        {/* Emergency Recovery Key */}
        <div className="p-4 border border-slate-200 rounded-lg bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-xs font-semibold text-slate-900">
              Kode Pemulihan PIN Darurat (Arsip Admin)
            </div>
            <p className="text-[11px] text-slate-600 mt-0.5">
              {securityConfig.recoveryCredential
                ? `Aktif (dibuat/diperbarui: ${securityConfig.recoveryCredential.updatedAt}).`
                : 'Belum dibuat.'}
            </p>
            {freshRecoveryCode && (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-1 bg-slate-900 text-white font-mono text-xs font-semibold rounded select-all">
                  {freshRecoveryCode}
                </span>
                <button
                  type="button"
                  onClick={() => handleDownloadRecoveryTxt(freshRecoveryCode)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 cursor-pointer"
                >
                  <Download className="w-3 h-3" />
                  <span>Unduh (.txt)</span>
                </button>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={handleRegenerateRecovery}
            className="px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {securityConfig.recoveryCredential
              ? 'Buat Kode Pemulihan Baru'
              : 'Buat Kode Pemulihan'}
          </button>
        </div>

        {/* Per-Operator Passwords */}
        <div className="pt-3 border-t border-slate-200 space-y-4">
          <div className="flex items-start gap-2.5">
            <KeyRound className="w-4 h-4 text-slate-700 mt-0.5 shrink-0" />
            <div>
              <h4 className="text-sm font-semibold text-slate-900">
                PIN Pribadi Masing-Masing Operator (Verifikasi Amprah Loket Bersama)
              </h4>
              <p className="text-xs text-slate-500">
                Jika didaftarkan untuk seorang operator, sistem akan meminta PIN tersebut sebelum menyimpan atau menghapus riwayat amprah atas namanya.
              </p>
            </div>
          </div>

          <form
            onSubmit={handleSetOperatorCredential}
            className="flex flex-col sm:flex-row gap-2.5"
          >
            <input
              type="text"
              list="known-ops-security"
              value={opNameInput}
              onChange={(e) => setOpNameInput(e.target.value)}
              placeholder="Nama Operator (harus sama dengan Operator Cetak)"
              className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
              required
            />
            <datalist id="known-ops-security">
              {knownOperators.map((op) => (
                <option key={op} value={op} />
              ))}
            </datalist>
            <input
              type="password"
              value={opPassInput}
              onChange={(e) => setOpPassInput(e.target.value)}
              placeholder="PIN / Sandi Operator (min 4 karakter)"
              className="sm:w-64 px-3 py-2 text-xs border border-slate-300 rounded-lg"
              required
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Simpan PIN Operator</span>
            </button>
          </form>

          {opFeedback && (
            <p className="text-xs text-emerald-700 font-medium">{opFeedback}</p>
          )}

          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-4">Nama Operator</th>
                  <th className="py-2.5 px-4">Status Enkripsi</th>
                  <th className="py-2.5 px-4">Diperbarui</th>
                  <th className="py-2.5 px-4 text-right">Hapus</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {securityConfig.operatorCredentials.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-slate-500">
                      Belum ada PIN operator tambahan (operator yang login dengan akun Google terdaftar dapat langsung mencatat amprah).
                    </td>
                  </tr>
                ) : (
                  securityConfig.operatorCredentials.map((oc) => (
                    <tr key={oc.operatorKey} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-medium text-slate-900">
                        {oc.operatorNama}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-emerald-700">
                        PBKDF2-SHA256 Aktif
                      </td>
                      <td className="py-2.5 px-4 text-slate-500">
                        {oc.credential.updatedAt}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            handleDeleteOperatorCredential(
                              oc.operatorKey,
                              oc.operatorNama
                            )
                          }
                          aria-label={`Hapus sandi ${oc.operatorNama}`}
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
      </div>

      {/* Audit Log */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-slate-700" />
            <h4 className="text-sm font-semibold text-slate-900">
              Catatan Audit Aktivitas Terproteksi (Cloud)
            </h4>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            {auditLogs.length} aktivitas tercatat
          </span>
        </div>

        <div className="overflow-x-auto max-h-64">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-4 whitespace-nowrap">Waktu</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Pelaku &amp; Peran</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Aktivitas</th>
                <th className="py-2.5 px-4">Keterangan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {auditLogs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-6 text-center text-slate-500">
                    Belum ada log aktivitas keamanan.
                  </td>
                </tr>
              ) : (
                auditLogs.slice(0, 40).map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50">
                    <td className="py-2 px-4 font-mono text-slate-500 whitespace-nowrap">
                      {log.timestamp}
                    </td>
                    <td className="py-2 px-4 whitespace-nowrap">
                      <span className="font-medium text-slate-900">{log.actor}</span>{' '}
                      <span className="text-slate-400">· {log.role}</span>
                    </td>
                    <td className="py-2 px-4 font-medium text-slate-800 whitespace-nowrap">
                      {log.action}
                    </td>
                    <td className="py-2 px-4 text-slate-600">{log.detail}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
