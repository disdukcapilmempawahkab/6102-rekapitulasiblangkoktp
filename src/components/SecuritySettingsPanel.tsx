import React, { useState } from 'react';
import { KeyRound, ShieldCheck, Trash2, UserPlus, History, Download } from 'lucide-react';
import { AuditLogEntry, SecurityConfig } from '../types/ktp';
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
  onUpdateSecurityConfig: (next: SecurityConfig) => void;
  onAddAuditLog: (
    actor: string,
    role: AuditLogEntry['role'],
    action: string,
    detail: string
  ) => void;
}

export const SecuritySettingsPanel: React.FC<SecuritySettingsPanelProps> = ({
  securityConfig,
  knownOperators,
  auditLogs,
  onUpdateSecurityConfig,
  onAddAuditLog,
}) => {
  const [newAdminPass, setNewAdminPass] = useState('');
  const [newGudangPass, setNewGudangPass] = useState('');
  const [roleFeedback, setRoleFeedback] = useState('');

  const [opNameInput, setOpNameInput] = useState('');
  const [opPassInput, setOpPassInput] = useState('');
  const [opFeedback, setOpFeedback] = useState('');
  const [freshRecoveryCode, setFreshRecoveryCode] = useState<string | null>(null);

  const handleRegenerateRecovery = async () => {
    const code = generateRecoveryCode();
    const cred = await hashPassword(normalizeRecoveryCode(code));
    onUpdateSecurityConfig({ ...securityConfig, recoveryCredential: cred });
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
      'Gunakan kode ini pada menu "Akses Petugas -> Lupa kata sandi?"',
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
      setRoleFeedback('Kata sandi Admin minimal 6 karakter.');
      return;
    }
    const cred = await hashPassword(newAdminPass);
    onUpdateSecurityConfig({ ...securityConfig, adminCredential: cred });
    onAddAuditLog('Admin', 'Admin', 'Ubah Sandi Admin', 'Kata sandi Admin diperbarui');
    setNewAdminPass('');
    setRoleFeedback('Kata sandi Admin berhasil diperbarui dan dienkripsi.');
  };

  const handleUpdateGudangPass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newGudangPass.length < 6) {
      setRoleFeedback('Kata sandi Petugas Ruang Khusus minimal 6 karakter.');
      return;
    }
    const cred = await hashPassword(newGudangPass);
    onUpdateSecurityConfig({ ...securityConfig, petugasGudangCredential: cred });
    onAddAuditLog(
      'Admin',
      'Admin',
      'Ubah Sandi Petugas Gudang',
      'Kata sandi Petugas Ruang Khusus Blangko diperbarui'
    );
    setNewGudangPass('');
    setRoleFeedback('Kata sandi Petugas Ruang Khusus berhasil diperbarui dan dienkripsi.');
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
    onUpdateSecurityConfig({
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
      `Kata sandi amprah diatur untuk ${cleanName}`
    );
    setOpNameInput('');
    setOpPassInput('');
    setOpFeedback(`Kata sandi terenkripsi untuk operator ${cleanName} berhasil disimpan.`);
  };

  const handleDeleteOperatorCredential = (operatorKey: string, operatorNama: string) => {
    onUpdateSecurityConfig({
      ...securityConfig,
      operatorCredentials: securityConfig.operatorCredentials.filter(
        (c) => c.operatorKey !== operatorKey
      ),
    });
    onAddAuditLog(
      'Admin',
      'Admin',
      'Hapus Sandi Operator',
      `Kata sandi amprah dihapus untuk ${operatorNama}`
    );
  };

  return (
    <div className="space-y-6">
      {/* Password Roles */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
        <div className="flex items-start gap-3">
          <div className="p-2 bg-slate-100 text-slate-800 rounded-lg shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Pengamanan Sandi Terenkripsi (Admin, Petugas Ruang Khusus &amp; Operator)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Seluruh kata sandi disimpan dalam bentuk hash teracak (PBKDF2-SHA256) tanpa teks asli.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <form
            onSubmit={handleUpdateAdminPass}
            className="p-4 border border-slate-200 rounded-lg space-y-3 bg-slate-50/50"
          >
            <div className="text-xs font-semibold text-slate-900">
              1. Kata Sandi Admin (Menu Sumber Data &amp; Sistem)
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
              2. Kata Sandi Petugas Ruang Blangko (Khusus Stok Hibah)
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
              Kode Pemulihan Darurat (Untuk Reset Jika Lupa Sandi Admin)
            </div>
            <p className="text-[11px] text-slate-600 mt-0.5">
              {securityConfig.recoveryCredential
                ? `Aktif (dibuat/diperbarui: ${securityConfig.recoveryCredential.updatedAt}).`
                : 'Belum dibuat. Buat sekarang dan simpan arsipnya agar bisa mereset sandi jika lupa.'}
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
                Kata Sandi Pribadi Masing-Masing Operator (Verifikasi Amprah Blangko)
              </h4>
              <p className="text-xs text-slate-500">
                Operator wajib memasukkan kata sandinya masing-masing saat mencatat pengambilan (amprah) atau menghapus riwayat amprah atas namanya.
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
              placeholder="Nama Operator (harus sama dengan Nama Opt)"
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
              <span>Simpan Sandi Operator</span>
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
                      Belum ada kata sandi operator terdaftar. Tambahkan kata sandi untuk masing-masing operator di atas.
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
              Catatan Audit Aktivitas Terproteksi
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
