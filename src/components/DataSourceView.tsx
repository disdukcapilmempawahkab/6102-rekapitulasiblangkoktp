import React, { useRef, useState } from 'react';
import {
  Download,
  FileSpreadsheet,
  Link2,
  RefreshCw,
  Upload,
  RotateCcw,
  Trash2,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { DEFAULT_LOGO_PATH, DEFAULT_SETTINGS } from '../data/sampleData';
import {
  AppSettings,
  AuditLogEntry,
  PrintRecord,
  SecurityConfig,
  StaffInvite,
} from '../types/ktp';
import {
  generateGoogleFormCsvTemplate,
  parseGoogleFormSpreadsheet,
  resolveGoogleSheetCsvUrl,
} from '../utils/csvParser';
import { formatJabatanLines } from '../utils/pdfReport';
import { isValidHttpUrl } from '../utils/security';
import { SecuritySettingsPanel } from './SecuritySettingsPanel';

interface DataSourceViewProps {
  settings: AppSettings;
  securityConfig: SecurityConfig;
  knownOperators: string[];
  auditLogs: AuditLogEntry[];
  staffInvites: StaffInvite[];
  onSaveStaffInvite: (
    invite: Omit<StaffInvite, 'emailKey' | 'updatedAt'>
  ) => Promise<void>;
  onDeleteStaffInvite: (emailKey: string, email: string) => Promise<void>;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onUpdateSecurityConfig: (next: SecurityConfig) => Promise<void> | void;
  onAddAuditLog: (
    actor: string,
    role: AuditLogEntry['role'],
    action: string,
    detail: string
  ) => void;
  onImportRecords: (records: PrintRecord[], mode: 'replace' | 'append') => void;
  onSyncGoogleSheet: (url: string) => Promise<{ ok: boolean; message: string }>;
  onLoadSampleData: () => void;
  onClearAllData: () => void;
  onExportBackupJson: () => void;
  onImportBackupJson: (jsonText: string) => Promise<{ ok: boolean; message: string }> | { ok: boolean; message: string };
  totalRecordsCount: number;
}

export const DataSourceView: React.FC<DataSourceViewProps> = ({
  settings,
  securityConfig,
  knownOperators,
  auditLogs,
  staffInvites,
  onSaveStaffInvite,
  onDeleteStaffInvite,
  onUpdateSettings,
  onUpdateSecurityConfig,
  onAddAuditLog,
  onImportRecords,
  onSyncGoogleSheet,
  onLoadSampleData,
  onClearAllData,
  onExportBackupJson,
  onImportBackupJson,
  totalRecordsCount,
}) => {
  const [subTab, setSubTab] = useState<'spreadsheet' | 'keamanan' | 'pengaturan'>(
    'spreadsheet'
  );
  const [sheetUrlInput, setSheetUrlInput] = useState(settings.googleSheetUrl);
  const [syncing, setSyncing] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [pasteText, setPasteText] = useState('');
  const [importMode, setImportMode] = useState<'replace' | 'append'>('replace');
  const [importFeedback, setImportFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [confirmClear, setConfirmClear] = useState(false);
  const [logoError, setLogoError] = useState('');

  const csvFileRef = useRef<HTMLInputElement | null>(null);
  const jsonFileRef = useRef<HTMLInputElement | null>(null);
  const logoFileRef = useRef<HTMLInputElement | null>(null);

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setLogoError('File logo harus berupa gambar PNG atau JPG.');
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      setLogoError('Ukuran file logo maksimal 3 MB.');
      return;
    }
    setLogoError('');
    const reader = new FileReader();
    reader.onload = () => {
      const rawDataUrl = String(reader.result || '');
      if (!rawDataUrl.startsWith('data:image/')) return;
      const img = new Image();
      img.onload = () => {
        const maxDim = 220;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          onUpdateSettings({ logoDataUrl: rawDataUrl });
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const compressed = canvas.toDataURL('image/png');
        if (compressed.length > 240000) {
          setLogoError('Logo terlalu besar setelah diproses. Pilih gambar PNG/JPG yang lebih ringkas.');
          return;
        }
        onUpdateSettings({ logoDataUrl: compressed });
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSyncClick = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = sheetUrlInput.trim();
    if (!raw) {
      setSyncFeedback({
        type: 'error',
        text: 'Masukkan URL Google Sheets atau URL CSV terlebih dahulu.',
      });
      return;
    }
    if (!isValidHttpUrl(raw)) {
      setSyncFeedback({
        type: 'error',
        text: 'URL tidak valid. Gunakan tautan https:// dari Google Sheets.',
      });
      return;
    }
    setSyncing(true);
    setSyncFeedback(null);
    const result = await onSyncGoogleSheet(raw);
    setSyncing(false);
    setSyncFeedback({
      type: result.ok ? 'success' : 'error',
      text: result.message,
    });
  };

  const processSpreadsheetText = (rawText: string, sourceLabel: string) => {
    const parsed = parseGoogleFormSpreadsheet(rawText);
    if (parsed.records.length === 0) {
      setImportFeedback({
        type: 'error',
        text:
          parsed.warnings[0] ||
          `Tidak ada baris valid yang terbaca dari ${sourceLabel}. Periksa kembali header kolomnya.`,
      });
      return;
    }
    onImportRecords(parsed.records, importMode);
    const skipNote =
      parsed.skippedRows > 0
        ? ` (${parsed.skippedRows} baris dilewati karena tanggal/operator kosong)`
        : '';
    setImportFeedback({
      type: 'success',
      text: `Berhasil memuat ${parsed.records.length} baris laporan cetak dari ${sourceLabel}${skipNote}.`,
    });
    setPasteText('');
  };

  const handleCsvUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      processSpreadsheetText(content, file.name);
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const handleDownloadTemplate = () => {
    const csv = generateGoogleFormCsvTemplate();
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Template_Respons_Google_Form_KTPel_Mempawah.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleJsonUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const res = await onImportBackupJson(String(reader.result || ''));
      setImportFeedback({
        type: res.ok ? 'success' : 'error',
        text: res.message,
      });
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const resolvedPreview = sheetUrlInput.trim()
    ? resolveGoogleSheetCsvUrl(sheetUrlInput.trim())
    : '';

  return (
    <div className="space-y-6">
      {/* Sub-Menu Sumber Data & Keamanan */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg"
          role="tablist"
          aria-label="Sub Menu Sumber Data"
        >
          {(
            [
              { key: 'spreadsheet', label: 'Koneksi Spreadsheet & CSV' },
              { key: 'keamanan', label: 'Keamanan, Tim & Sandi' },
              { key: 'pengaturan', label: 'Kop PDF & Cadangan' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setSubTab(tab.key)}
              className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                subTab === tab.key
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <span className="text-xs text-slate-500 px-2">
          Khusus Admin Pengelola
        </span>
      </div>

      {/* SUB-TAB 1: KEAMANAN & KATA SANDI */}
      {subTab === 'keamanan' && (
        <SecuritySettingsPanel
          securityConfig={securityConfig}
          knownOperators={knownOperators}
          auditLogs={auditLogs}
          staffInvites={staffInvites}
          onSaveStaffInvite={onSaveStaffInvite}
          onDeleteStaffInvite={onDeleteStaffInvite}
          onUpdateSecurityConfig={onUpdateSecurityConfig}
          onAddAuditLog={onAddAuditLog}
        />
      )}

      {/* SUB-TAB 2: KONEKSI GOOGLE SHEETS & CSV */}
      {subTab === 'spreadsheet' && (
        <>
          {/* 1. Koneksi Langsung Google Sheets (Published CSV) */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="p-2 bg-blue-50 text-blue-700 rounded-lg shrink-0">
              <Link2 className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Hubungkan Langsung ke Spreadsheet Google Form (Real-Time)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Setelah disinkronkan oleh Admin, seluruh baris data langsung tersimpan ke Cloud Database pusat dan otomatis muncul di perangkat Kepala Dinas &amp; operator lain.
              </p>
            </div>
          </div>
          {settings.lastSyncedAt && (
            <span className="text-xs text-slate-500 font-mono">
              Sinkron terakhir: {settings.lastSyncedAt}
            </span>
          )}
        </div>

        <form onSubmit={handleSyncClick} className="space-y-3">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="url"
              value={sheetUrlInput}
              onChange={(e) => setSheetUrlInput(e.target.value)}
              placeholder="Tempel link Google Sheets (contoh: https://docs.google.com/spreadsheets/d/.../pub?output=csv)"
              className="flex-1 px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <button
              type="submit"
              disabled={syncing}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span>{syncing ? 'Menyinkronkan...' : 'Sinkronkan Google Sheets'}</span>
            </button>
          </div>

          {resolvedPreview && resolvedPreview !== sheetUrlInput.trim() && (
            <p className="text-[11px] text-slate-500 font-mono break-all">
              Endpoint CSV otomatis: {resolvedPreview}
            </p>
          )}

          {syncFeedback && (
            <div
              className={`flex items-start gap-2 p-3 rounded-lg text-xs ${
                syncFeedback.type === 'success'
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : 'bg-red-50 text-red-800 border border-red-200'
              }`}
            >
              {syncFeedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{syncFeedback.text}</span>
            </div>
          )}
        </form>

        <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 text-xs text-slate-600 space-y-1.5">
          <div className="font-semibold text-slate-800">
            Cara Menghubungkan Spreadsheet Google Form (Hanya 1 Kali Pengaturan):
          </div>
          <ol className="list-decimal list-inside space-y-1">
            <li>
              Buka Google Sheets hasil respons Google Form laporan cetak KTP-el Anda.
            </li>
            <li>
              Klik menu <strong>File → Bagikan (Share) → Publikasikan ke web (Publish to web)</strong>.
            </li>
            <li>
              Pilih sheet respons form Anda, ubah format dari &quot;Halaman Web&quot; menjadi{' '}
              <strong>Nilai yang dipisahkan koma (.csv)</strong>, lalu klik <strong>Publikasikan</strong>.
            </li>
            <li>
              Salin tautan CSV tersebut dan tempel pada kolom di atas. Setiap kali Kepala Dinas membuka halaman ini dan menekan <em>Sinkronkan</em>, data terbaru langsung terbaca.
            </li>
          </ol>
        </div>
      </div>

      {/* 2. Upload CSV / Paste langsung dari Spreadsheet */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="p-2 bg-slate-100 text-slate-700 rounded-lg shrink-0">
              <FileSpreadsheet className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Impor File CSV / Tempel Salinan Tabel Google Sheets
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Alternatif offline/lokal jika spreadsheet tidak dipublikasikan ke web
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Unduh Template CSV</span>
            </button>
            <button
              type="button"
              onClick={() => csvFileRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Pilih File .CSV / .TSV</span>
            </button>
            <input
              ref={csvFileRef}
              type="file"
              accept=".csv,.tsv,.txt"
              onChange={handleCsvUpload}
              className="hidden"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700">
          <span className="font-medium">Mode Impor:</span>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="radio"
              name="importMode"
              checked={importMode === 'replace'}
              onChange={() => setImportMode('replace')}
            />
            <span>Ganti semua data respons saat ini (disarankan untuk sinkronisasi penuh)</span>
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="radio"
              name="importMode"
              checked={importMode === 'append'}
              onChange={() => setImportMode('append')}
            />
            <span>Tambahkan ke data yang sudah ada</span>
          </label>
        </div>

        <div className="space-y-2">
          <label className="block text-xs font-medium text-slate-700">
            Atau blok &amp; salin (Ctrl+C) tabel langsung dari Google Sheets / Excel, lalu tempel (Ctrl+V) di bawah ini:
          </label>
          <textarea
            rows={4}
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            placeholder={`Timestamp\tEmail Address\tTanggal Cetak\tLokasi Pelayanan\tOperator Cetak\tPerekaman Baru\tKTP Hilang\tPerubahan Data\tGanti Foto\tGanti Tanda Tangan\tKTP Rusak\tLuar Domisili\tBerhasil\tGagal`}
            className="w-full p-3 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => processSpreadsheetText(pasteText, 'teks tempelan')}
              disabled={!pasteText.trim()}
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
            >
              Proses &amp; Muat Data Tempelan
            </button>
          </div>
        </div>

        {importFeedback && (
          <div
            className={`flex items-start gap-2 p-3 rounded-lg text-xs ${
              importFeedback.type === 'success'
                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                : 'bg-red-50 text-red-800 border border-red-200'
            }`}
          >
            {importFeedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{importFeedback.text}</span>
          </div>
        )}
      </div>
        </>
      )}

      {/* SUB-TAB 3: KOP PDF, PEJABAT PENANDATANGAN, BATAS PERINGATAN & CADANGAN */}
      {subTab === 'pengaturan' && (
        <>
          {/* Frame 1: Pengaturan KOP Surat PDF */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Pengaturan KOP Surat PDF
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Format kop surat resmi lengkap dengan logo di sebelah kiri teks untuk hasil unduhan PDF
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    kopPemerintah: DEFAULT_SETTINGS.kopPemerintah,
                    namaInstansi: DEFAULT_SETTINGS.namaInstansi,
                    alamatInstansi: DEFAULT_SETTINGS.alamatInstansi,
                    kontakInstansi: DEFAULT_SETTINGS.kontakInstansi,
                    logoDataUrl: null,
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset KOP Standar Mempawah</span>
              </button>
            </div>

            {/* Live KOP Surat Preview */}
            <div className="border border-slate-200 rounded-lg p-4 bg-white overflow-x-auto">
              <div className="min-w-[540px] max-w-3xl mx-auto">
                <div className="flex items-center justify-center gap-3.5 pb-2.5 px-2">
                  <img
                    src={settings.logoDataUrl || DEFAULT_LOGO_PATH}
                    alt="Logo Kabupaten Mempawah"
                    referrerPolicy="no-referrer"
                    className="w-16 h-16 object-contain shrink-0"
                  />
                  <div className="text-center text-slate-900 leading-tight">
                    <div className="text-sm font-normal tracking-wide uppercase">
                      {settings.kopPemerintah || 'PEMERINTAH KABUPATEN MEMPAWAH'}
                    </div>
                    <div className="text-lg sm:text-xl font-bold tracking-tight uppercase mt-0.5">
                      {settings.namaInstansi || 'DINAS KEPENDUDUKAN DAN PENCATATAN SIPIL'}
                    </div>
                    <div className="text-xs text-slate-700 mt-0.5">
                      {settings.alamatInstansi}
                    </div>
                    {settings.kontakInstansi && (
                      <div className="text-xs text-slate-700 mt-0.5">
                        {settings.kontakInstansi}
                      </div>
                    )}
                  </div>
                </div>
                <div className="border-t-[3px] border-slate-900 pt-[2px]">
                  <div className="border-t border-slate-900" />
                </div>
              </div>
            </div>

            {/* Logo Upload Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
              <div className="text-xs text-slate-600">
                <span className="font-semibold text-slate-800">Logo KOP Surat:</span>{' '}
                {settings.logoDataUrl
                  ? 'Menggunakan file logo unggahan khusus'
                  : 'Menggunakan Logo Resmi Kabupaten Mempawah bawaan'}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => logoFileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Unggah File Logo (.PNG/.JPG)</span>
                </button>
                {settings.logoDataUrl && (
                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ logoDataUrl: null })}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer"
                  >
                    Pakai Logo Bawaan
                  </button>
                )}
                <input
                  ref={logoFileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleLogoUpload}
                  className="hidden"
                />
              </div>
            </div>
            {logoError && <p className="text-xs text-red-600">{logoError}</p>}

            {/* 4-Line KOP Text Fields */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Baris 1 — Pemerintah Daerah
                </label>
                <input
                  type="text"
                  value={settings.kopPemerintah}
                  onChange={(e) => onUpdateSettings({ kopPemerintah: e.target.value })}
                  placeholder="PEMERINTAH KABUPATEN MEMPAWAH"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Baris 2 — Nama Dinas / Instansi
                </label>
                <input
                  type="text"
                  value={settings.namaInstansi}
                  onChange={(e) => onUpdateSettings({ namaInstansi: e.target.value })}
                  placeholder="DINAS KEPENDUDUKAN DAN PENCATATAN SIPIL"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Baris 3 — Alamat Jalan
                </label>
                <input
                  type="text"
                  value={settings.alamatInstansi}
                  onChange={(e) => onUpdateSettings({ alamatInstansi: e.target.value })}
                  placeholder="Jalan Raden Kusno Provinsi Kalimantan Barat"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Baris 4 — Telepon, Email &amp; Kode Pos
                </label>
                <input
                  type="text"
                  value={settings.kontakInstansi}
                  onChange={(e) => onUpdateSettings({ kontakInstansi: e.target.value })}
                  placeholder="Telp. (0561) 691131, Email: disdukcapilmpwh6102@gmail.com, Kode Pos: 78912"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          </div>

          {/* Frame 2: Pejabat Penanda Tangan PDF */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Pejabat Penanda Tangan PDF
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Jabatan, Nama (tebal bergaris bawah), Pangkat/Golongan Ruang, dan NIP bersifat opsional serta dapat disesuaikan manual (misal Kepala, Plt., Plh., atau sesuai SK Bupati Mempawah).
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    jabatanKepalaDinas: DEFAULT_SETTINGS.jabatanKepalaDinas,
                    namaKepalaDinas: DEFAULT_SETTINGS.namaKepalaDinas,
                    pangkatKepalaDinas: DEFAULT_SETTINGS.pangkatKepalaDinas,
                    nipKepalaDinas: DEFAULT_SETTINGS.nipKepalaDinas,
                    tampilkanPengelolaDiPdf: DEFAULT_SETTINGS.tampilkanPengelolaDiPdf,
                    jabatanPengelolaBlangko: DEFAULT_SETTINGS.jabatanPengelolaBlangko,
                    namaPengelolaBlangko: DEFAULT_SETTINGS.namaPengelolaBlangko,
                    pangkatPengelolaBlangko: DEFAULT_SETTINGS.pangkatPengelolaBlangko,
                    nipPengelolaBlangko: DEFAULT_SETTINGS.nipPengelolaBlangko,
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Penanda Tangan</span>
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Kolom Pejabat 1 (Pimpinan / Kepala / Plt. / Plh.) */}
              <div className="border border-slate-200 rounded-lg p-4 space-y-3.5 bg-slate-50/50">
                <div>
                  <div className="text-sm font-semibold text-slate-900">
                    Penanda Tangan I (Pimpinan Dinas)
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Posisi kiri bawah (atau kanan bawah bila Penanda Tangan II dinonaktifkan)
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Jabatan <span className="text-slate-400 font-normal">(bebas ubah: Kepala / Plt. / Plh. — otomatis 3 baris rapi di PDF)</span>
                  </label>
                  <input
                    type="text"
                    list="jabatan-pimpinan-presets"
                    value={settings.jabatanKepalaDinas}
                    onChange={(e) =>
                      onUpdateSettings({ jabatanKepalaDinas: e.target.value })
                    }
                    placeholder="Contoh: Kepala Dinas Kependudukan dan Pencatatan Sipil Kabupaten Mempawah"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  />
                  <datalist id="jabatan-pimpinan-presets">
                    <option value="Kepala Dinas Kependudukan dan Pencatatan Sipil Kabupaten Mempawah" />
                    <option value="Plt. Kepala Dinas Kependudukan dan Pencatatan Sipil Kabupaten Mempawah" />
                    <option value="Plh. Kepala Dinas Kependudukan dan Pencatatan Sipil Kabupaten Mempawah" />
                  </datalist>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Nama Pejabat &amp; Gelar <span className="text-slate-400 font-normal">(opsional, dicetak tebal &amp; garis bawah)</span>
                  </label>
                  <input
                    type="text"
                    value={settings.namaKepalaDinas}
                    onChange={(e) =>
                      onUpdateSettings({ namaKepalaDinas: e.target.value })
                    }
                    placeholder="Contoh: Drs. H. Ahmad Fauzi, M.Si"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Pangkat &amp; Golongan Ruang <span className="text-slate-400 font-normal">(opsional)</span>
                    </label>
                    <input
                      type="text"
                      value={settings.pangkatKepalaDinas}
                      onChange={(e) =>
                        onUpdateSettings({ pangkatKepalaDinas: e.target.value })
                      }
                      placeholder="Contoh: Pembina Utama Muda (IV/c)"
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      NIP <span className="text-slate-400 font-normal">(opsional)</span>
                    </label>
                    <input
                      type="text"
                      value={settings.nipKepalaDinas}
                      onChange={(e) =>
                        onUpdateSettings({ nipKepalaDinas: e.target.value })
                      }
                      placeholder="Contoh: NIP. 19700101 199503 1 001"
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
              </div>

              {/* Kolom Pejabat 2 (Pengelola Persediaan Blangko / Sesuai SK Bupati) */}
              <div className="border border-slate-200 rounded-lg p-4 space-y-3.5 bg-slate-50/50">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      Penanda Tangan II (Sesuai SK Bupati)
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Posisi kanan bawah laporan PDF (opsional)
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={settings.tampilkanPengelolaDiPdf !== false}
                      onChange={(e) =>
                        onUpdateSettings({
                          tampilkanPengelolaDiPdf: e.target.checked,
                        })
                      }
                      className="rounded border-slate-300"
                    />
                    <span>Tampilkan di PDF</span>
                  </label>
                </div>

                {settings.tampilkanPengelolaDiPdf !== false ? (
                  <>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Jabatan <span className="text-slate-400 font-normal">(disesuaikan SK Bupati Mempawah)</span>
                      </label>
                      <input
                        type="text"
                        value={settings.jabatanPengelolaBlangko}
                        onChange={(e) =>
                          onUpdateSettings({
                            jabatanPengelolaBlangko: e.target.value,
                          })
                        }
                        placeholder="Contoh: Pengelola Persediaan Blangko KTP-el / Pengurus Barang"
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Nama Pejabat &amp; Gelar <span className="text-slate-400 font-normal">(opsional, dicetak tebal &amp; garis bawah)</span>
                      </label>
                      <input
                        type="text"
                        value={settings.namaPengelolaBlangko}
                        onChange={(e) =>
                          onUpdateSettings({ namaPengelolaBlangko: e.target.value })
                        }
                        placeholder="Contoh: Siti Rahmawati, S.AP"
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Pangkat &amp; Golongan Ruang <span className="text-slate-400 font-normal">(opsional)</span>
                        </label>
                        <input
                          type="text"
                          value={settings.pangkatPengelolaBlangko}
                          onChange={(e) =>
                            onUpdateSettings({
                              pangkatPengelolaBlangko: e.target.value,
                            })
                          }
                          placeholder="Contoh: Penata Muda Tk. I (III/b)"
                          className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          NIP <span className="text-slate-400 font-normal">(opsional)</span>
                        </label>
                        <input
                          type="text"
                          value={settings.nipPengelolaBlangko}
                          onChange={(e) =>
                            onUpdateSettings({ nipPengelolaBlangko: e.target.value })
                          }
                          placeholder="Contoh: NIP. 19850510 201001 2 005"
                          className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                        />
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="p-4 bg-white border border-dashed border-slate-300 rounded-lg text-xs text-slate-600 leading-relaxed">
                    Penanda Tangan II sedang disembunyikan dari output dokumen PDF. Saat Anda menekan <strong>Unduh Laporan PDF</strong>, hanya blok pengesahan <strong>Penanda Tangan I</strong> yang akan dicetak di sisi kanan bawah laporan.
                  </div>
                )}
              </div>
            </div>

            {/* Pratinjau Blok Tanda Tangan PDF */}
            <div className="border border-slate-200 rounded-lg p-4 bg-white">
              <div className="text-[11px] font-medium text-slate-400 uppercase tracking-wider mb-3">
                Pratinjau Susunan Tanda Tangan di PDF (Rata Tengah)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs text-slate-900">
                {settings.tampilkanPengelolaDiPdf !== false ? (
                  <>
                    <div className="space-y-0.5 text-center sm:justify-self-center sm:min-w-[260px]">
                      <div>Mengetahui,</div>
                      {formatJabatanLines(settings.jabatanKepalaDinas).map(
                        (line, idx) => (
                          <div key={idx} className="font-bold leading-snug">
                            {line}
                          </div>
                        )
                      )}
                      <div className="h-8" />
                      {settings.namaKepalaDinas.trim() && (
                        <div className="font-bold underline underline-offset-2">
                          {settings.namaKepalaDinas}
                        </div>
                      )}
                      {settings.pangkatKepalaDinas.trim() && (
                        <div className="font-normal">{settings.pangkatKepalaDinas}</div>
                      )}
                      {settings.nipKepalaDinas.trim() && (
                        <div className="font-normal">{settings.nipKepalaDinas}</div>
                      )}
                    </div>
                    <div className="space-y-0.5 text-center sm:justify-self-center sm:min-w-[260px]">
                      <div>Mempawah, [Tanggal Cetak Laporan]</div>
                      {formatJabatanLines(settings.jabatanPengelolaBlangko).map(
                        (line, idx) => (
                          <div key={idx} className="font-bold leading-snug">
                            {line}
                          </div>
                        )
                      )}
                      <div className="h-8" />
                      {settings.namaPengelolaBlangko.trim() && (
                        <div className="font-bold underline underline-offset-2">
                          {settings.namaPengelolaBlangko}
                        </div>
                      )}
                      {settings.pangkatPengelolaBlangko.trim() && (
                        <div className="font-normal">{settings.pangkatPengelolaBlangko}</div>
                      )}
                      {settings.nipPengelolaBlangko.trim() && (
                        <div className="font-normal">{settings.nipPengelolaBlangko}</div>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="sm:col-start-2 sm:justify-self-center sm:min-w-[260px] space-y-0.5 text-center">
                    <div>Mempawah, [Tanggal Cetak Laporan]</div>
                    {formatJabatanLines(settings.jabatanKepalaDinas).map(
                      (line, idx) => (
                        <div key={idx} className="font-bold leading-snug">
                          {line}
                        </div>
                      )
                    )}
                    <div className="h-8" />
                    {settings.namaKepalaDinas.trim() && (
                      <div className="font-bold underline underline-offset-2">
                        {settings.namaKepalaDinas}
                      </div>
                    )}
                    {settings.pangkatKepalaDinas.trim() && (
                      <div className="font-normal">{settings.pangkatKepalaDinas}</div>
                    )}
                    {settings.nipKepalaDinas.trim() && (
                      <div className="font-normal">{settings.nipKepalaDinas}</div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Frame 3: Pengaturan Batas Peringatan Stok */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Pengaturan Batas Peringatan Stok
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Ambang batas minimal keping sebelum status peringatan amprah aktif
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Batas Peringatan Sisa Laci Meja Operator (Keping)
                </label>
                <input
                  type="number"
                  min={1}
                  value={settings.ambangBatasMeja}
                  onChange={(e) =>
                    onUpdateSettings({
                      ambangBatasMeja: Math.max(
                        1,
                        parseInt(e.target.value || '25', 10) || 25
                      ),
                    })
                  }
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Jika sisa laci meja operator ≤ angka ini, status berubah menjadi &quot;Segera Amprah&quot;.
                </p>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Batas Peringatan Ruang Penyimpanan Khusus (Keping)
                </label>
                <input
                  type="number"
                  min={1}
                  value={settings.ambangBatasGudang}
                  onChange={(e) =>
                    onUpdateSettings({
                      ambangBatasGudang: Math.max(
                        1,
                        parseInt(e.target.value || '2000', 10) || 2000
                      ),
                    })
                  }
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Acuan batas aman cadangan blangko di ruang khusus penyimpanan dinas.
                </p>
              </div>
            </div>
          </div>

      {/* 4. Backup / Reset / Mode Kosong & Panduan GitHub Pages */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Cadangkan Data &amp; Mode Awal (Produksi Kosong vs Simulasi)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Saat ini tersimpan <strong>{totalRecordsCount}</strong> baris respons cetak di Cloud Database pusat.
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={onExportBackupJson}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Ekspor Backup (.JSON)</span>
            </button>

            <button
              type="button"
              onClick={() => jsonFileRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Pulihkan Backup (.JSON)</span>
            </button>
            <input
              ref={jsonFileRef}
              type="file"
              accept=".json"
              onChange={handleJsonUpload}
              className="hidden"
            />

            <button
              type="button"
              onClick={onLoadSampleData}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Muat Contoh Simulasi</span>
            </button>
          </div>

          <div className="pt-2 border-t border-slate-100">
            {!confirmClear ? (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Kosongkan Semua Data (Mulai Database Kosong)</span>
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-xs">
                <span className="text-red-800 font-medium">
                  Hapus seluruh data simulasi/saat ini agar bersih untuk data asli?
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onClearAllData();
                    setConfirmClear(false);
                  }}
                  className="px-3 py-1.5 font-medium text-white bg-red-600 rounded-md hover:bg-red-700 cursor-pointer"
                >
                  Ya, Kosongkan
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="px-3 py-1.5 font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h3 className="text-base font-semibold text-slate-900">
            Arsitektur Sinkronisasi Cloud Real-Time &amp; Akses Tim
          </h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            Seluruh data stok hibah, amprah meja operator, laporan cetak Google Form, dan pengaturan KOP PDF tersimpan terpusat di <strong>Cloud Firestore</strong> dan otomatis tersinkron secara real-time di semua perangkat:
          </p>
          <ul className="text-xs text-slate-600 space-y-1.5 list-disc list-inside leading-relaxed">
            <li>
              <strong>Pemantauan Langsung Kepala Dinas:</strong> Saat tautan dibuka dari HP atau laptop atasan, tampilan terbuka dalam <strong>Mode Publik (Read-Only)</strong> dengan data langsung terbaru tanpa perlu login atau salin-tempel file.
            </li>
            <li>
              <strong>Privasi Email Terjaga:</strong> Alamat email pelapor Google Form disembunyikan pada tampilan publik dan hanya dapat diakses oleh akun Admin terverifikasi.
            </li>
            <li>
              <strong>Kontrol Akses Berbasis Akun Google:</strong> Pengubahan data memerlukan login Google resmi sesuai peran (<strong>Admin</strong>, <strong>Petugas Ruang Khusus</strong>, atau <strong>Operator Cetak</strong>) yang didaftarkan pada tab <em>Keamanan, Tim &amp; Sandi</em>.
            </li>
          </ul>
        </div>
      </div>
        </>
      )}
    </div>
  );
};
