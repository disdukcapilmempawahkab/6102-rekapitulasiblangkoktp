import React, { useEffect, useMemo, useRef, useState } from 'react';
import { User, onAuthStateChanged, signOut } from 'firebase/auth';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  Download,
  Lock,
  RefreshCw,
  SlidersHorizontal,
} from 'lucide-react';
import { AuthGateModal } from './components/AuthGateModal';
import { ChartsPanel } from './components/ChartsPanel';
import { DataSourceView } from './components/DataSourceView';
import { PeriodRecapView } from './components/PeriodRecapView';
import { StockOperatorView } from './components/StockOperatorView';
import {
  DEFAULT_SETTINGS,
  SAMPLE_AMPRAH,
  SAMPLE_GRANTS,
  SAMPLE_PRINT_RECORDS,
} from './data/sampleData';
import { auth } from './firebase';
import {
  AccessRole,
  ActiveTab,
  AmprahRecord,
  AppSettings,
  AuditLogEntry,
  DatePresetKey,
  GrantStockRecord,
  PrintRecord,
  SecurityConfig,
  StaffInvite,
} from './types/ktp';
import {
  computeGlobalStockSnapshot,
  computePeriodAnalytics,
  formatAngka,
  formatTanggalID,
  getPresetDateRange,
  normalizeOperatorKey,
} from './utils/calculations';
import {
  normalizePrintRecord,
  parseGoogleFormSpreadsheet,
  resolveGoogleSheetCsvUrl,
} from './utils/csvParser';
import {
  clearAllOperationalDataInCloud,
  deleteAmprahFromCloud,
  deleteGrantFromCloud,
  deletePrintRecordFromCloud,
  deleteStaffInviteFromCloud,
  resolveCloudRoleForUser,
  saveAmprahToCloud,
  saveAppConfigToCloud,
  saveAuditLogToCloud,
  saveGrantToCloud,
  saveSecurityConfigToCloud,
  saveSinglePrintRecordToCloud,
  saveStaffInviteToCloud,
  seedCloudDataset,
  subscribeAdminAuditLogs,
  subscribeAdminPrintEmails,
  subscribePublicAmprah,
  subscribePublicAppConfig,
  subscribePublicGrants,
  subscribePublicPrintRecords,
  subscribeStaffInvites,
  subscribeStaffSecurityCredentials,
  syncPrintRecordsToCloud,
} from './utils/firestoreService';
import { downloadRekapPdf } from './utils/pdfReport';
import { DEFAULT_SECURITY_CONFIG } from './utils/security';

const LS_KEYS = {
  RECORDS: 'mempawah_ktpel_v1_records',
  GRANTS: 'mempawah_ktpel_v1_grants',
  AMPRAH: 'mempawah_ktpel_v1_amprah',
  SETTINGS: 'mempawah_ktpel_v1_settings',
};

function loadJsonFromStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function App() {
  // Firebase Auth & Cloud Role State
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [accessRole, setAccessRole] = useState<AccessRole>('publik');
  const [staffOperatorNama, setStaffOperatorNama] = useState('');
  const [unregisteredEmail, setUnregisteredEmail] = useState<string | null>(null);
  const [roleLoading, setRoleLoading] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  // Cloud Synchronized Operational State
  const [cloudConfigExists, setCloudConfigExists] = useState<boolean | null>(null);
  const [publicPrintRecords, setPublicPrintRecords] = useState<PrintRecord[]>([]);
  const [adminEmailMap, setAdminEmailMap] = useState<Record<string, string>>({});
  const [grants, setGrants] = useState<GrantStockRecord[]>([]);
  const [amprahList, setAmprahList] = useState<AmprahRecord[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [isSampleMode, setIsSampleMode] = useState<boolean>(false);
  const [securityConfig, setSecurityConfig] = useState<SecurityConfig>(
    DEFAULT_SECURITY_CONFIG
  );
  const [staffInvites, setStaffInvites] = useState<StaffInvite[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);

  const [activeTab, setActiveTab] = useState<ActiveTab>('ringkasan');

  // Merge Admin-only raw operator emails into printRecords when logged in as Admin
  const printRecords = useMemo<PrintRecord[]>(() => {
    if (accessRole !== 'admin') return publicPrintRecords;
    return publicPrintRecords.map((rec) => ({
      ...rec,
      email: adminEmailMap[rec.id] ?? rec.email,
    }));
  }, [publicPrintRecords, adminEmailMap, accessRole]);

  // Local pre-cloud legacy data check (for one-click Admin migration if needed)
  const legacyLocalData = useMemo(() => {
    const localRecs = loadJsonFromStorage<Partial<PrintRecord>[]>(
      LS_KEYS.RECORDS,
      []
    ).map(normalizePrintRecord);
    const localGrants = loadJsonFromStorage<GrantStockRecord[]>(
      LS_KEYS.GRANTS,
      []
    );
    const localAmprah = loadJsonFromStorage<AmprahRecord[]>(LS_KEYS.AMPRAH, []);
    const localSettings = loadJsonFromStorage<Partial<AppSettings>>(
      LS_KEYS.SETTINGS,
      {}
    );
    return {
      hasData:
        localRecs.length > 0 || localGrants.length > 0 || localAmprah.length > 0,
      records: localRecs,
      grants: localGrants,
      amprahList: localAmprah,
      settings: { ...DEFAULT_SETTINGS, ...localSettings },
    };
  }, []);

  // Subscribe to Firebase Auth State
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setAccessRole('publik');
        setStaffOperatorNama('');
        setUnregisteredEmail(null);
        setRoleLoading(false);
        setAuthReady(true);
        return;
      }

      setRoleLoading(true);
      try {
        const res = await resolveCloudRoleForUser(user);
        setAccessRole(res.role);
        setStaffOperatorNama(res.operatorNama);
        setUnregisteredEmail(res.unregisteredEmail || null);
      } finally {
        setRoleLoading(false);
        setAuthReady(true);
      }
    });
    return unsubscribe;
  }, []);

  // Enforce tab permissions when accessRole changes
  useEffect(() => {
    if (accessRole === 'publik') {
      if (activeTab === 'stok-operator' || activeTab === 'data-sumber') {
        setActiveTab('ringkasan');
      }
    } else if (accessRole !== 'admin' && activeTab === 'data-sumber') {
      setActiveTab('ringkasan');
    }
  }, [accessRole, activeTab]);

  // Subscribe to Public Real-Time Cloud Collections (Always live for Kepala Dinas & Team)
  const initialRangeAppliedRef = useRef(false);

  useEffect(() => {
    if (!authReady) return;

    const unsubConfig = subscribePublicAppConfig((data) => {
      if (!data) {
        setCloudConfigExists(false);
        return;
      }
      setCloudConfigExists(true);
      setIsSampleMode(data.isSampleMode);
      setSettings({ ...DEFAULT_SETTINGS, ...data.settings });
    });

    const unsubGrants = subscribePublicGrants((list) => {
      setGrants(list);
    });

    const unsubAmprah = subscribePublicAmprah((list) => {
      setAmprahList(list);
    });

    const unsubPrintRecords = subscribePublicPrintRecords((list) => {
      setPublicPrintRecords(list);
      if (!initialRangeAppliedRef.current && list.length > 0) {
        initialRangeAppliedRef.current = true;
        const range = getPresetDateRange('minggu-ini', list);
        setStartDate(range.startDate);
        setEndDate(range.endDate);
      }
    });

    return () => {
      unsubConfig();
      unsubGrants();
      unsubAmprah();
      unsubPrintRecords();
    };
  }, [authReady]);

  // Subscribe to Protected Collections based on Verified Cloud Role
  const uid = firebaseUser?.uid || null;

  useEffect(() => {
    if (!authReady || !uid || accessRole === 'publik') {
      setSecurityConfig(DEFAULT_SECURITY_CONFIG);
      return;
    }

    const unsubSecurity = subscribeStaffSecurityCredentials((cfg) => {
      setSecurityConfig(cfg || DEFAULT_SECURITY_CONFIG);
    });

    return () => {
      unsubSecurity();
    };
  }, [authReady, uid, accessRole]);

  useEffect(() => {
    if (!authReady || !uid || accessRole !== 'admin') {
      setAdminEmailMap({});
      setStaffInvites([]);
      setAuditLogs([]);
      return;
    }

    const unsubEmails = subscribeAdminPrintEmails((map) => {
      setAdminEmailMap(map);
    });
    const unsubInvites = subscribeStaffInvites((invites) => {
      setStaffInvites(invites);
    });
    const unsubAudit = subscribeAdminAuditLogs((logs) => {
      setAuditLogs(logs);
    });

    return () => {
      unsubEmails();
      unsubInvites();
      unsubAudit();
    };
  }, [authReady, uid, accessRole]);

  // Date & Scope Filters
  const [datePreset, setDatePreset] = useState<DatePresetKey>('minggu-ini');
  const initialRange = useMemo(
    () => getPresetDateRange('minggu-ini', []),
    []
  );
  const [startDate, setStartDate] = useState<string>(initialRange.startDate);
  const [endDate, setEndDate] = useState<string>(initialRange.endDate);
  const [lokasiFilter, setLokasiFilter] = useState<string>('ALL');
  const [operatorFilter, setOperatorFilter] = useState<string>('ALL');

  const [quickSyncing, setQuickSyncing] = useState(false);
  const [cloudBusy, setCloudBusy] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? null : curr));
    }, 4500);
  };

  const applyPreset = (preset: DatePresetKey) => {
    setDatePreset(preset);
    if (preset !== 'kustom') {
      const range = getPresetDateRange(preset, printRecords);
      setStartDate(range.startDate);
      setEndDate(range.endDate);
    }
  };

  const addAuditLog = (
    actor: string,
    role: AuditLogEntry['role'],
    action: string,
    detail: string
  ) => {
    if (!firebaseUser || accessRole === 'publik') return;
    const entry: AuditLogEntry = {
      id: `audit_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toLocaleString('id-ID'),
      actor,
      role,
      action,
      detail,
    };
    void saveAuditLogToCloud(entry, firebaseUser.uid);
  };

  // Debounced Cloud Settings Persistence (avoids writing on every keystroke)
  const settingsTimerRef = useRef<number | null>(null);
  const latestSettingsRef = useRef<AppSettings>(settings);
  latestSettingsRef.current = settings;
  const latestSampleModeRef = useRef<boolean>(isSampleMode);
  latestSampleModeRef.current = isSampleMode;

  useEffect(() => {
    return () => {
      if (settingsTimerRef.current) {
        window.clearTimeout(settingsTimerRef.current);
      }
    };
  }, []);

  const handleUpdateSettings = (patch: Partial<AppSettings>) => {
    const nextSettings = { ...latestSettingsRef.current, ...patch };
    latestSettingsRef.current = nextSettings;
    setSettings(nextSettings);

    if (!firebaseUser || accessRole !== 'admin') return;
    const activeUid = firebaseUser.uid;
    if (settingsTimerRef.current) {
      window.clearTimeout(settingsTimerRef.current);
    }
    settingsTimerRef.current = window.setTimeout(() => {
      void saveAppConfigToCloud(
        latestSettingsRef.current,
        latestSampleModeRef.current,
        activeUid
      );
    }, 1000);
  };

  // Known Locations & Operators across all records
  const knownLocations = useMemo(() => {
    const set = new Set<string>();
    printRecords.forEach((r) => {
      if (r.lokasiPelayanan) set.add(r.lokasiPelayanan);
    });
    return Array.from(set).sort();
  }, [printRecords]);

  const knownOperators = useMemo(() => {
    const map = new Map<string, string>();
    amprahList.forEach((a) => {
      const k = normalizeOperatorKey(a.operatorNama);
      if (k && !map.has(k))
        map.set(k, a.operatorNama.trim().replace(/\s+/g, ' '));
    });
    printRecords.forEach((r) => {
      const k = normalizeOperatorKey(r.operatorNama);
      if (k && !map.has(k))
        map.set(k, r.operatorNama.trim().replace(/\s+/g, ' '));
    });
    return Array.from(map.entries())
      .map(([key, label]) => ({ key, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [amprahList, printRecords]);

  // Real-time stock & period analytics
  const stockSnapshot = useMemo(
    () =>
      computeGlobalStockSnapshot(
        grants,
        amprahList,
        printRecords,
        settings.ambangBatasMeja
      ),
    [grants, amprahList, printRecords, settings.ambangBatasMeja]
  );

  const analytics = useMemo(
    () =>
      computePeriodAnalytics(
        printRecords,
        startDate,
        endDate,
        lokasiFilter,
        operatorFilter
      ),
    [printRecords, startDate, endDate, lokasiFilter, operatorFilter]
  );

  const lowDeskOperators = useMemo(
    () =>
      stockSnapshot.operatorDeskStocks.filter(
        (d) => d.statusStok === 'rendah' || d.statusStok === 'habis'
      ),
    [stockSnapshot.operatorDeskStocks]
  );

  // Handlers wired to Cloud Firestore
  const handleSyncGoogleSheet = async (
    rawUrl: string
  ): Promise<{ ok: boolean; message: string }> => {
    if (!firebaseUser || accessRole !== 'admin') {
      return {
        ok: false,
        message: 'Hanya akun Google Admin yang dapat menyimpan sinkronisasi spreadsheet ke Cloud.',
      };
    }

    const csvUrl = resolveGoogleSheetCsvUrl(rawUrl);
    try {
      const response = await fetch(csvUrl, { cache: 'no-store' });
      if (!response.ok) {
        return {
          ok: false,
          message: `Gagal mengambil data (HTTP ${response.status}). Pastikan Google Sheets sudah di-"Publikasikan ke web" dalam format CSV.`,
        };
      }
      const csvText = await response.text();
      if (
        csvText.trim().startsWith('<!DOCTYPE html') ||
        csvText.includes('<html')
      ) {
        return {
          ok: false,
          message:
            'Tautan mengembalikan halaman HTML, bukan CSV. Di Google Sheets pilih File → Bagikan → Publikasikan ke web → format Nilai yang dipisahkan koma (.csv).',
        };
      }

      const parsed = parseGoogleFormSpreadsheet(csvText);
      const nowStr = new Date().toLocaleString('id-ID');
      const nextSettings: AppSettings = {
        ...latestSettingsRef.current,
        googleSheetUrl: rawUrl,
        lastSyncedAt: nowStr,
      };
      setSettings(nextSettings);
      setIsSampleMode(false);

      await saveAppConfigToCloud(nextSettings, false, firebaseUser.uid);
      await syncPrintRecordsToCloud(parsed.records, 'replace', firebaseUser.uid);

      addAuditLog(
        firebaseUser.email || 'Admin',
        'Admin',
        'Sinkronisasi Google Sheets',
        `Menyimpan ${parsed.records.length} baris laporan cetak ke Cloud`
      );

      if (parsed.records.length === 0) {
        return {
          ok: true,
          message:
            'Terhubung ke Google Sheets, namun tabel respons saat ini masih kosong (0 baris data).',
        };
      }
      return {
        ok: true,
        message: `Berhasil menyinkronkan ${parsed.records.length} baris laporan cetak ke Cloud Database.`,
      };
    } catch {
      return {
        ok: false,
        message:
          'Tidak dapat terhubung langsung karena pembatasan jaringan/CORS. Gunakan tautan "Publish to web (.csv)" atau impor lewat file CSV.',
      };
    }
  };

  const handleQuickRefresh = async () => {
    if (accessRole !== 'admin') {
      setAuthModalOpen(true);
      return;
    }
    if (!settings.googleSheetUrl) {
      setActiveTab('data-sumber');
      return;
    }
    setQuickSyncing(true);
    const res = await handleSyncGoogleSheet(settings.googleSheetUrl);
    setQuickSyncing(false);
    showToast(res.message);
  };

  const handleImportRecords = async (
    records: PrintRecord[],
    mode: 'replace' | 'append'
  ) => {
    if (!firebaseUser || accessRole !== 'admin') return;
    setCloudBusy(true);
    try {
      await syncPrintRecordsToCloud(records, mode, firebaseUser.uid);
      if (isSampleMode || !cloudConfigExists) {
        await saveAppConfigToCloud(settings, false, firebaseUser.uid);
      }
      addAuditLog(
        firebaseUser.email || 'Admin',
        'Admin',
        'Impor Data Spreadsheet',
        `${mode === 'replace' ? 'Mengganti' : 'Menambah'} ${records.length} baris respons di Cloud`
      );
      if (records.length > 0 && datePreset === 'semua') {
        const range = getPresetDateRange('semua', records);
        setStartDate(range.startDate);
        setEndDate(range.endDate);
      }
      showToast(`${records.length} baris data berhasil disinkronkan ke Cloud.`);
    } finally {
      setCloudBusy(false);
    }
  };

  const handleAddManualRecord = async (
    rec: Omit<PrintRecord, 'id' | 'timestamp'>
  ) => {
    if (!firebaseUser || accessRole !== 'admin') return;
    const newRec: PrintRecord = {
      ...rec,
      id: `manual_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toLocaleString('id-ID'),
    };
    await saveSinglePrintRecordToCloud(newRec, firebaseUser.uid);
    if (isSampleMode || !cloudConfigExists) {
      await saveAppConfigToCloud(settings, false, firebaseUser.uid);
    }
    addAuditLog(
      firebaseUser.email || 'Admin',
      'Admin',
      'Tambah Laporan Manual',
      `${rec.operatorNama} · ${rec.totalCetak} keping (${rec.tanggalCetak})`
    );
    showToast(
      `Laporan cetak ${rec.operatorNama} berhasil disimpan ke Cloud Database.`
    );
  };

  const handleDeleteRecord = async (id: string) => {
    if (!firebaseUser || accessRole !== 'admin') return;
    await deletePrintRecordFromCloud(id);
    addAuditLog(
      firebaseUser.email || 'Admin',
      'Admin',
      'Hapus Log Cetak',
      `Menghapus baris ID ${id}`
    );
    showToast('Baris laporan cetak dihapus dari Cloud Database.');
  };

  const handleAddGrant = async (grant: Omit<GrantStockRecord, 'id'>) => {
    if (
      !firebaseUser ||
      (accessRole !== 'admin' && accessRole !== 'petugas_gudang')
    ) {
      return;
    }
    const newGrant: GrantStockRecord = {
      ...grant,
      id: `grant_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    };
    await saveGrantToCloud(newGrant, firebaseUser.uid);
    if (accessRole === 'admin' && (isSampleMode || !cloudConfigExists)) {
      await saveAppConfigToCloud(settings, false, firebaseUser.uid);
    }
    showToast(
      `Stok masuk +${formatAngka(grant.jumlah)} keping berhasil disimpan ke Cloud.`
    );
  };

  const handleDeleteGrant = async (id: string) => {
    if (
      !firebaseUser ||
      (accessRole !== 'admin' && accessRole !== 'petugas_gudang')
    ) {
      return;
    }
    await deleteGrantFromCloud(id);
    showToast('Riwayat hibah dihapus dari Cloud.');
  };

  const handleAddAmprah = async (amprah: Omit<AmprahRecord, 'id'>) => {
    if (!firebaseUser || accessRole === 'publik') return;
    const newAmprah: AmprahRecord = {
      ...amprah,
      id: `amprah_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    };
    await saveAmprahToCloud(newAmprah, firebaseUser.uid);
    if (accessRole === 'admin' && (isSampleMode || !cloudConfigExists)) {
      await saveAppConfigToCloud(settings, false, firebaseUser.uid);
    }
    showToast(
      `Pengambilan ${formatAngka(amprah.jumlah)} keping oleh ${amprah.operatorNama} tersinkron ke Cloud.`
    );
  };

  const handleDeleteAmprah = async (id: string) => {
    if (!firebaseUser || accessRole === 'publik') return;
    await deleteAmprahFromCloud(id);
    showToast('Riwayat amprah dihapus dari Cloud.');
  };

  const handleLoadSampleData = async () => {
    if (!firebaseUser || accessRole !== 'admin') return;
    setCloudBusy(true);
    try {
      await seedCloudDataset({
        settings,
        grants: SAMPLE_GRANTS,
        amprahList: SAMPLE_AMPRAH,
        printRecords: SAMPLE_PRINT_RECORDS,
        isSampleMode: true,
        uid: firebaseUser.uid,
      });
      const range = getPresetDateRange('minggu-ini', SAMPLE_PRINT_RECORDS);
      setDatePreset('minggu-ini');
      setStartDate(range.startDate);
      setEndDate(range.endDate);
      addAuditLog(
        firebaseUser.email || 'Admin',
        'Admin',
        'Muat Data Simulasi',
        'Memuat dataset simulasi ke Cloud Database'
      );
      showToast('Data simulasi contoh berhasil dimuat ke Cloud Database.');
    } finally {
      setCloudBusy(false);
    }
  };

  const handleMigrateLegacyLocalToCloud = async () => {
    if (!firebaseUser || accessRole !== 'admin') return;
    setCloudBusy(true);
    try {
      await seedCloudDataset({
        settings: legacyLocalData.settings,
        grants: legacyLocalData.grants,
        amprahList: legacyLocalData.amprahList,
        printRecords: legacyLocalData.records,
        isSampleMode: false,
        uid: firebaseUser.uid,
      });
      addAuditLog(
        firebaseUser.email || 'Admin',
        'Admin',
        'Migrasi Data Lokal ke Cloud',
        `Memindahkan ${legacyLocalData.records.length} laporan, ${legacyLocalData.grants.length} hibah, ${legacyLocalData.amprahList.length} amprah ke Cloud`
      );
      showToast('Data lama di browser berhasil dipindahkan ke Cloud Database.');
    } finally {
      setCloudBusy(false);
    }
  };

  const handleInitializeEmptyCloud = async () => {
    if (!firebaseUser || accessRole !== 'admin') return;
    setCloudBusy(true);
    try {
      await saveAppConfigToCloud(settings, false, firebaseUser.uid);
      showToast('Cloud Database siap digunakan untuk data produksi.');
    } finally {
      setCloudBusy(false);
    }
  };

  const handleClearAllData = async () => {
    if (!firebaseUser || accessRole !== 'admin') return;
    setCloudBusy(true);
    try {
      await clearAllOperationalDataInCloud(settings, firebaseUser.uid);
      addAuditLog(
        firebaseUser.email || 'Admin',
        'Admin',
        'Kosongkan Database',
        'Mengosongkan seluruh data operasional di Cloud untuk produksi'
      );
      showToast('Semua data Cloud dikosongkan. Siap diisi data asli.');
    } finally {
      setCloudBusy(false);
    }
  };

  const handleExportBackupJson = () => {
    if (accessRole !== 'admin') return;
    const payload = {
      exportedAt: new Date().toISOString(),
      settings,
      securityConfig,
      auditLogs,
      grants,
      amprahList,
      printRecords,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Backup_Blangko_KTPel_Mempawah_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleImportBackupJson = async (
    jsonText: string
  ): Promise<{ ok: boolean; message: string }> => {
    if (!firebaseUser || accessRole !== 'admin') {
      return { ok: false, message: 'Akses ditolak. Memerlukan akun Admin.' };
    }
    try {
      const parsed = JSON.parse(jsonText);
      const nextSettings: AppSettings =
        parsed.settings && typeof parsed.settings === 'object'
          ? { ...settings, ...parsed.settings }
          : settings;
      const nextRecords: PrintRecord[] = Array.isArray(parsed.printRecords)
        ? parsed.printRecords.map(normalizePrintRecord)
        : printRecords;
      const nextGrants: GrantStockRecord[] = Array.isArray(parsed.grants)
        ? parsed.grants
        : grants;
      const nextAmprah: AmprahRecord[] = Array.isArray(parsed.amprahList)
        ? parsed.amprahList
        : amprahList;

      setCloudBusy(true);
      await seedCloudDataset({
        settings: nextSettings,
        grants: nextGrants,
        amprahList: nextAmprah,
        printRecords: nextRecords,
        isSampleMode: false,
        uid: firebaseUser.uid,
      });

      if (parsed.securityConfig && typeof parsed.securityConfig === 'object') {
        const mergedSec = { ...securityConfig, ...parsed.securityConfig };
        await saveSecurityConfigToCloud(mergedSec, firebaseUser.uid);
      }

      addAuditLog(
        firebaseUser.email || 'Admin',
        'Admin',
        'Pulihkan Backup JSON',
        'Memulihkan cadangan lengkap ke Cloud Database'
      );
      return {
        ok: true,
        message: 'Cadangan data (.json) berhasil dipulihkan dan disinkronkan ke Cloud.',
      };
    } catch {
      return {
        ok: false,
        message: 'Format file JSON tidak valid atau gagal memproses cadangan.',
      };
    } finally {
      setCloudBusy(false);
    }
  };

  const handleSaveStaffInvite = async (
    invite: Omit<StaffInvite, 'emailKey' | 'updatedAt'>
  ) => {
    if (!firebaseUser || accessRole !== 'admin') return;
    await saveStaffInviteToCloud(invite, firebaseUser.uid);
    addAuditLog(
      firebaseUser.email || 'Admin',
      'Admin',
      'Kelola Akses Tim Google',
      `${invite.email} (${invite.role}${invite.operatorNama ? ` · ${invite.operatorNama}` : ''}) - ${invite.active ? 'Aktif' : 'Nonaktif'}`
    );
    showToast(`Akses Google untuk ${invite.email} berhasil disimpan.`);
  };

  const handleDeleteStaffInvite = async (emailKey: string, email: string) => {
    if (!firebaseUser || accessRole !== 'admin') return;
    await deleteStaffInviteFromCloud(emailKey);
    addAuditLog(
      firebaseUser.email || 'Admin',
      'Admin',
      'Hapus Akses Tim Google',
      `Mencabut akses ${email}`
    );
    showToast(`Akses untuk ${email} dihapus.`);
  };

  const handleUpdateSecurityConfig = async (next: SecurityConfig) => {
    if (!firebaseUser || accessRole !== 'admin') return;
    setSecurityConfig(next);
    await saveSecurityConfigToCloud(next, firebaseUser.uid);
  };

  const handleDownloadPdf = async () => {
    const opLabel =
      operatorFilter === 'ALL'
        ? 'Semua Operator'
        : knownOperators.find((o) => o.key === operatorFilter)?.label ||
          operatorFilter;

    await downloadRekapPdf({
      settings,
      startDate,
      endDate,
      lokasiFilter,
      operatorFilterLabel: opLabel,
      stock: stockSnapshot,
      analytics,
    });
    showToast('Laporan rekapitulasi PDF berhasil diunduh.');
  };

  const isEmptyDatabase =
    printRecords.length === 0 && grants.length === 0 && amprahList.length === 0;

  const visibleNavItems: Array<{ key: ActiveTab; label: string }> =
    accessRole === 'admin'
      ? [
          { key: 'ringkasan', label: 'Ringkasan' },
          { key: 'rekap-periode', label: 'Rekap Laporan' },
          { key: 'stok-operator', label: 'Stok & Meja' },
          { key: 'data-sumber', label: 'Sumber Data' },
        ]
      : accessRole === 'petugas_gudang' || accessRole === 'operator'
      ? [
          { key: 'ringkasan', label: 'Ringkasan' },
          { key: 'rekap-periode', label: 'Rekap Laporan' },
          { key: 'stok-operator', label: 'Stok & Meja' },
        ]
      : [
          { key: 'ringkasan', label: 'Ringkasan' },
          { key: 'rekap-periode', label: 'Rekap Laporan' },
        ];

  const handleLockSession = async () => {
    await signOut(auth);
    setActiveTab('ringkasan');
    showToast('Keluar dari akun Google dan kembali ke Mode Publik (Hanya Baca).');
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* TOP BAR CONTRACT: 3 Zones separated by gap-8 */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-element brand wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('ringkasan')}
            className="font-display text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Disdukcapil Mempawah
          </button>

          {/* Zone 2: Public shows Ringkasan + Rekap Laporan + Akses Petugas; Unlocked shows protected tabs */}
          <nav
            className="hidden md:flex items-center gap-6 text-sm font-medium"
            aria-label="Navigasi Utama"
          >
            {visibleNavItems.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key)}
                className={`py-1 whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                  activeTab === item.key
                    ? 'border-blue-700 text-slate-900 font-semibold'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            ))}

            {accessRole === 'publik' ? (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="py-1 whitespace-nowrap shrink-0 border-b-2 border-transparent text-slate-500 hover:text-slate-900 transition-colors cursor-pointer"
              >
                Akses Petugas
              </button>
            ) : (
              <button
                type="button"
                onClick={handleLockSession}
                className="py-1 whitespace-nowrap shrink-0 border-b-2 border-transparent text-amber-700 hover:text-amber-900 transition-colors cursor-pointer"
              >
                Keluar ({accessRole === 'admin' ? 'Admin' : accessRole === 'petugas_gudang' ? 'Gudang' : 'Operator'})
              </button>
            )}
          </nav>

          {/* Zone 3: 1 primary CTA button */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Unduh Laporan PDF</span>
            </button>
          </div>
        </div>

        {/* Mobile Nav Strip */}
        <div className="md:hidden border-t border-slate-100 px-4 py-2 flex items-center gap-4 overflow-x-auto text-xs font-medium">
          {visibleNavItems.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setActiveTab(item.key)}
              className={`py-1 whitespace-nowrap shrink-0 border-b-2 ${
                activeTab === item.key
                  ? 'border-blue-700 text-slate-900 font-semibold'
                  : 'border-transparent text-slate-600'
              }`}
            >
              {item.label}
            </button>
          ))}
          {accessRole === 'publik' ? (
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="py-1 whitespace-nowrap shrink-0 border-b-2 border-transparent text-slate-500"
            >
              Akses Petugas
            </button>
          ) : (
            <button
              type="button"
              onClick={handleLockSession}
              className="py-1 whitespace-nowrap shrink-0 border-b-2 border-transparent text-amber-700"
            >
              Keluar Sesi
            </button>
          )}
        </div>
      </header>

      <main className="flex-1 max-w-[1360px] w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Page Heading & Institutional Context (Zero-pill metadata) */}
        <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 [text-wrap:balance]">
              Rekapitulasi Cetak &amp; Persediaan Blangko KTP-el
            </h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
              <span>{settings.namaInstansi}</span>
              <span aria-hidden="true">·</span>
              <span>
                Periode: {formatTanggalID(startDate)} s/d {formatTanggalID(endDate)}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {settings.googleSheetUrl
                  ? `Sinkron Cloud + Sheets${settings.lastSyncedAt ? ` (${settings.lastSyncedAt})` : ''}`
                  : isSampleMode
                  ? 'Sinkron Cloud Real-Time (Mode Simulasi)'
                  : 'Sinkron Cloud Real-Time'}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {accessRole === 'admin'
                  ? `Akses: Admin (${firebaseUser?.email})`
                  : accessRole === 'petugas_gudang'
                  ? `Akses: Petugas Ruang Khusus (${firebaseUser?.email})`
                  : accessRole === 'operator'
                  ? `Akses: Operator (${staffOperatorNama || firebaseUser?.email})`
                  : 'Mode Publik (Hanya Baca)'}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {accessRole === 'admin' && settings.googleSheetUrl && (
              <button
                type="button"
                onClick={handleQuickRefresh}
                disabled={quickSyncing || cloudBusy}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${quickSyncing ? 'animate-spin' : ''}`}
                />
                <span>{quickSyncing ? 'Menyinkronkan...' : 'Perbarui dari Sheets'}</span>
              </button>
            )}
            {accessRole === 'admin' && (
              <button
                type="button"
                onClick={() => setActiveTab('data-sumber')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Atur Spreadsheet &amp; Tim</span>
              </button>
            )}
          </div>
        </section>

        {/* Initial Cloud Activation Prompt for Admin when Cloud Config not yet created */}
        {cloudConfigExists === false && accessRole === 'admin' && (
          <div className="bg-blue-50 border border-blue-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="p-2 bg-blue-100 text-blue-700 rounded-lg shrink-0">
                <Cloud className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-blue-950">
                  Cloud Database Terhubung — Pilih Langkah Inisialisasi Awal
                </h2>
                <p className="text-xs text-blue-900 mt-0.5 max-w-2xl">
                  Database pusat sudah aktif dan siap menyinkronkan data ke semua perangkat. Pilih apakah ingin memuat data simulasi contoh, memindahkan data lama dari browser ini, atau langsung mulai kosong untuk data produksi.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {legacyLocalData.hasData && (
                <button
                  type="button"
                  disabled={cloudBusy}
                  onClick={handleMigrateLegacyLocalToCloud}
                  className="px-3.5 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
                >
                  Pindahkan Data Browser Lama ({legacyLocalData.records.length} lap.)
                </button>
              )}
              <button
                type="button"
                disabled={cloudBusy}
                onClick={handleLoadSampleData}
                className="px-3.5 py-2 text-xs font-medium text-blue-900 bg-white border border-blue-300 rounded-lg hover:bg-blue-100 disabled:opacity-60 cursor-pointer"
              >
                Muat Simulasi Contoh
              </button>
              <button
                type="button"
                disabled={cloudBusy}
                onClick={handleInitializeEmptyCloud}
                className="px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
              >
                Mulai Kosong (Produksi)
              </button>
            </div>
          </div>
        )}

        {/* Notice Banner when in Sample Simulation Mode */}
        {isSampleMode && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900">
            <div>
              <strong>Menampilkan Data Simulasi Contoh (Cloud)</strong> — Gunakan tampilan ini untuk melihat cara kerja rekap Senin–Jumat, sisa laci meja 10 keping, dan PDF.
              {accessRole === 'publik' &&
                ' Pengubahan atau pengosongan data hanya dapat dilakukan melalui Akses Petugas / Admin.'}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {accessRole === 'admin' ? (
                <>
                  <button
                    type="button"
                    onClick={() => setActiveTab('data-sumber')}
                    className="px-3 py-1.5 font-medium text-amber-900 bg-white border border-amber-300 rounded-md hover:bg-amber-100 cursor-pointer"
                  >
                    Hubungkan Google Sheets
                  </button>
                  <button
                    type="button"
                    disabled={cloudBusy}
                    onClick={handleClearAllData}
                    className="px-3 py-1.5 font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 cursor-pointer"
                  >
                    Kosongkan ke Data Asli
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 cursor-pointer"
                >
                  <Lock className="w-3 h-3" />
                  <span>Masuk Petugas / Admin</span>
                </button>
              )}
            </div>
          </div>
        )}

        {isEmptyDatabase &&
          activeTab !== 'data-sumber' &&
          !(cloudConfigExists === false && accessRole === 'admin') && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Database Cloud Masih Kosong
                </h2>
                <p className="text-xs text-slate-600 mt-1 max-w-2xl">
                  {accessRole === 'publik'
                    ? 'Admin belum menghubungkan spreadsheet Google Form atau mencatat stok hibah. Begitu Admin menyimpan data, seluruh perangkat akan otomatis menampilkan data terbaru.'
                    : 'Hubungkan tautan CSV Google Sheets respons Google Form Anda, impor file CSV, atau catat stok Hibah Kemendagri & Amprah operator terlebih dahulu.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {accessRole === 'admin' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setActiveTab('data-sumber')}
                      className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer"
                    >
                      Hubungkan Google Sheets / CSV
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('stok-operator')}
                      className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                    >
                      Catat Stok Hibah &amp; Amprah
                    </button>
                    <button
                      type="button"
                      disabled={cloudBusy}
                      onClick={handleLoadSampleData}
                      className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                    >
                      Muat Simulasi
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setAuthModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Masuk Petugas / Admin</span>
                  </button>
                )}
              </div>
            </div>
          )}

        {/* Toast Notification */}
        {toastMessage && (
          <div className="bg-slate-900 text-white px-4 py-2.5 rounded-lg text-xs flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{toastMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setToastMessage(null)}
              className="text-slate-400 hover:text-white text-xs cursor-pointer"
            >
              Tutup
            </button>
          </div>
        )}

        {/* 4-COLUMN REAL-TIME KPI STRIP (Always Visible on Top for Kepala Dinas) */}
        <section
          aria-label="Ringkasan Stok Real-Time"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs font-medium text-slate-500">
              Sisa Ruang Khusus Penyimpanan
            </div>
            <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-blue-700">
              {formatAngka(stockSnapshot.sisaRuangKhusus)}{' '}
              <span className="text-sm font-normal text-slate-500">keping</span>
            </div>
            <div className="mt-2 text-[11px] text-slate-500 font-mono tabular-nums">
              Hibah {formatAngka(stockSnapshot.totalHibahMasuk)} · Amprah{' '}
              {formatAngka(stockSnapshot.totalDiambilOperator)}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs font-medium text-slate-500">
              Sisa di Laci Meja Semua Operator
            </div>
            <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
              {formatAngka(stockSnapshot.totalSisaDiMejaSemua)}{' '}
              <span className="text-sm font-normal text-slate-500">keping</span>
            </div>
            <div className="mt-2 text-[11px]">
              {lowDeskOperators.length > 0 ? (
                <span className="inline-flex items-center gap-1 font-medium text-amber-700">
                  <AlertTriangle className="w-3 h-3 shrink-0" />
                  <span>
                    {lowDeskOperators.length} operator perlu amprah (≤{' '}
                    {settings.ambangBatasMeja})
                  </span>
                </span>
              ) : (
                <span className="text-emerald-700 font-medium">
                  Seluruh laci meja operator aman
                </span>
              )}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs font-medium text-slate-500">
              Hasil Cetak Periode Terpilih
            </div>
            <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
              {formatAngka(analytics.periodTotal)}{' '}
              <span className="text-sm font-normal text-slate-500">keping</span>
            </div>
            <div className="mt-2 text-[11px] text-slate-500 font-mono tabular-nums">
              <span className="text-emerald-700 font-medium">
                Berhasil {formatAngka(analytics.periodBerhasil)}
              </span>{' '}
              ·{' '}
              <span className="text-red-700 font-medium">
                Gagal {formatAngka(analytics.periodGagal)}
              </span>{' '}
              · {formatAngka(analytics.filteredRecords.length)} lap.
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs font-medium text-slate-500">
              Total Sisa Blangko Instansi
            </div>
            <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-emerald-700">
              {formatAngka(stockSnapshot.totalSisaInstansi)}{' '}
              <span className="text-sm font-normal text-slate-500">keping</span>
            </div>
            <div className="mt-2 text-[11px] text-slate-500 font-mono tabular-nums">
              Total tercetak semua waktu:{' '}
              {formatAngka(stockSnapshot.totalDicetakAllTime)}
            </div>
          </div>
        </section>

        {/* FILTER TOOLBAR (Visible on Ringkasan & Rekap Laporan) */}
        {(activeTab === 'ringkasan' || activeTab === 'rekap-periode') && (
          <section
            aria-label="Filter Periode Laporan"
            className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4"
          >
            {/* Preset Buttons */}
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
              {(
                [
                  { key: 'minggu-ini', label: 'Minggu Ini (Sen–Jum)' },
                  { key: 'minggu-lalu', label: 'Minggu Lalu' },
                  { key: 'bulan-ini', label: 'Bulan Ini' },
                  { key: 'semua', label: 'Semua Tanggal' },
                  { key: 'kustom', label: 'Pilih Tanggal' },
                ] as const
              ).map((preset) => (
                <button
                  key={preset.key}
                  type="button"
                  onClick={() => applyPreset(preset.key)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    datePreset === preset.key
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            {/* Custom Date Range + Location + Operator Filters */}
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2 text-xs">
                <label htmlFor="filter-start" className="text-slate-500 font-medium">
                  Dari
                </label>
                <input
                  id="filter-start"
                  type="date"
                  value={startDate}
                  onChange={(e) => {
                    setDatePreset('kustom');
                    setStartDate(e.target.value);
                  }}
                  className="px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <label htmlFor="filter-end" className="text-slate-500 font-medium">
                  s/d
                </label>
                <input
                  id="filter-end"
                  type="date"
                  value={endDate}
                  onChange={(e) => {
                    setDatePreset('kustom');
                    setEndDate(e.target.value);
                  }}
                  className="px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <select
                aria-label="Filter Lokasi Pelayanan"
                value={lokasiFilter}
                onChange={(e) => setLokasiFilter(e.target.value)}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="ALL">Semua Lokasi</option>
                {knownLocations.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter Operator Cetak"
                value={operatorFilter}
                onChange={(e) => setOperatorFilter(e.target.value)}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="ALL">Semua Operator</option>
                {knownOperators.map((op) => (
                  <option key={op.key} value={op.key}>
                    {op.label}
                  </option>
                ))}
              </select>
            </div>
          </section>
        )}

        {/* TAB 1: RINGKASAN EKSEKUTIF */}
        {activeTab === 'ringkasan' && (
          <div className="space-y-6">
            <ChartsPanel analytics={analytics} />

            {/* Side-by-side: Desk Drawer Real-Time + Monthly Operator Summary */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Desk Drawer Monitor Preview */}
              <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
                <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">
                      Sisa Blangko di Laci Meja Operator
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Otomatis dihitung: Total Amprah − Total Cetak Google Form
                    </p>
                  </div>
                  {accessRole !== 'publik' ? (
                    <button
                      type="button"
                      onClick={() => setActiveTab('stok-operator')}
                      className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Kelola Amprah
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setAuthModalOpen(true)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Lock className="w-3 h-3" />
                      <span>Terkunci</span>
                    </button>
                  )}
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                        <th className="py-2.5 px-4">Operator</th>
                        <th className="py-2.5 px-3 text-right">Diambil</th>
                        <th className="py-2.5 px-3 text-right">Dicetak</th>
                        <th className="py-2.5 px-4 text-right">Sisa Meja</th>
                        <th className="py-2.5 px-4">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {stockSnapshot.operatorDeskStocks.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-8 text-center text-xs text-slate-500">
                            Belum ada data amprah atau cetak operator.
                          </td>
                        </tr>
                      ) : (
                        stockSnapshot.operatorDeskStocks.map((op) => (
                          <tr key={op.operatorKey} className="hover:bg-slate-50/70">
                            <td className="py-2.5 px-4 font-medium text-slate-900">
                              {op.operatorNama}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                              {formatAngka(op.totalDiambil)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                              {formatAngka(op.totalDicetakAllTime)}
                            </td>
                            <td
                              className={`py-2.5 px-4 text-right font-mono tabular-nums font-semibold ${
                                op.statusStok === 'aman'
                                  ? 'text-slate-900'
                                  : op.statusStok === 'rendah'
                                  ? 'text-amber-700'
                                  : 'text-red-700'
                              }`}
                            >
                              {formatAngka(op.sisaDiMeja)}
                            </td>
                            <td className="py-2.5 px-4 text-xs whitespace-nowrap">
                              {op.statusStok === 'aman' && (
                                <span className="text-emerald-700 font-medium">Aman</span>
                              )}
                              {op.statusStok === 'rendah' && (
                                <span className="text-amber-700 font-medium">
                                  Segera Amprah
                                </span>
                              )}
                              {op.statusStok === 'habis' && (
                                <span className="text-red-700 font-medium">
                                  Habis / Cek Input
                                </span>
                              )}
                              {op.statusStok === 'belum_amprah' && (
                                <span className="text-red-700 font-medium">
                                  Belum Catat Amprah
                                </span>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Monthly per Operator Preview */}
              <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
                <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">
                      Rekap Per Bulan Per Nama Operator
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Ringkasan total cetak bulanan tiap operator pada periode dipilih
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('rekap-periode')}
                    className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Lihat Tabel Lengkap
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                        <th className="py-2.5 px-4">Bulan</th>
                        <th className="py-2.5 px-4">Operator Cetak</th>
                        <th className="py-2.5 px-3 text-right text-emerald-700">Berhasil</th>
                        <th className="py-2.5 px-3 text-right text-red-700">Gagal</th>
                        <th className="py-2.5 px-4 text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {analytics.monthlyOperatorSummary.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-8 text-center text-xs text-slate-500">
                            Belum ada data cetak pada rentang tanggal terpilih.
                          </td>
                        </tr>
                      ) : (
                        analytics.monthlyOperatorSummary.slice(0, 8).map((m) => (
                          <tr
                            key={`${m.monthKey}-${m.operatorKey}`}
                            className="hover:bg-slate-50/70"
                          >
                            <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">
                              {m.monthLabel}
                            </td>
                            <td className="py-2.5 px-4 font-medium text-slate-900">
                              {m.operatorNama}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-700">
                              {formatAngka(m.totalBerhasil)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-red-700">
                              {formatAngka(m.totalGagal)}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                              {formatAngka(m.totalCetak)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                    {analytics.monthlyOperatorSummary.length > 0 && (
                      <tfoot>
                        <tr className="bg-slate-100/80 border-t border-slate-200 text-sm font-semibold text-slate-900">
                          <td colSpan={2} className="py-2.5 px-4">
                            Total Keseluruhan Periode
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-700">
                            {formatAngka(analytics.periodBerhasil)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-red-700">
                            {formatAngka(analytics.periodGagal)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-blue-700">
                            {formatAngka(analytics.periodTotal)}
                          </td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: REKAP LAPORAN LENGKAP */}
        {activeTab === 'rekap-periode' && (
          <PeriodRecapView
            analytics={analytics}
            knownOperators={knownOperators.map((o) => o.label)}
            canEdit={accessRole === 'admin'}
            onAddManualRecord={handleAddManualRecord}
            onDeleteRecord={handleDeleteRecord}
          />
        )}

        {/* TAB 3: STOK RUANG KHUSUS & MEJA OPERATOR (Protected: Staff / Petugas / Admin) */}
        {activeTab === 'stok-operator' && accessRole !== 'publik' && (
          <StockOperatorView
            stock={stockSnapshot}
            grants={grants}
            amprahList={amprahList}
            knownOperators={knownOperators.map((o) => o.label)}
            ambangBatasMeja={settings.ambangBatasMeja}
            accessRole={accessRole}
            staffOperatorNama={staffOperatorNama}
            securityConfig={securityConfig}
            onAddGrant={handleAddGrant}
            onDeleteGrant={handleDeleteGrant}
            onAddAmprah={handleAddAmprah}
            onDeleteAmprah={handleDeleteAmprah}
            onAddAuditLog={addAuditLog}
          />
        )}

        {/* TAB 4: SUMBER DATA & PENGATURAN (Protected: Admin Only) */}
        {activeTab === 'data-sumber' && accessRole === 'admin' && (
          <DataSourceView
            settings={settings}
            securityConfig={securityConfig}
            knownOperators={knownOperators.map((o) => o.label)}
            auditLogs={auditLogs}
            staffInvites={staffInvites}
            onSaveStaffInvite={handleSaveStaffInvite}
            onDeleteStaffInvite={handleDeleteStaffInvite}
            onUpdateSettings={handleUpdateSettings}
            onUpdateSecurityConfig={handleUpdateSecurityConfig}
            onAddAuditLog={addAuditLog}
            onImportRecords={handleImportRecords}
            onSyncGoogleSheet={handleSyncGoogleSheet}
            onLoadSampleData={handleLoadSampleData}
            onClearAllData={handleClearAllData}
            onExportBackupJson={handleExportBackupJson}
            onImportBackupJson={handleImportBackupJson}
            totalRecordsCount={printRecords.length}
          />
        )}
      </main>

      <AuthGateModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        firebaseUser={firebaseUser}
        accessRole={accessRole}
        staffOperatorNama={staffOperatorNama}
        unregisteredEmail={unregisteredEmail}
        roleLoading={roleLoading}
      />

      <footer className="border-t border-slate-200 bg-white mt-8">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
          <span>
            Dinas Kependudukan dan Pencatatan Sipil Kabupaten Mempawah · Pelaporan Agregat Blangko KTP-el
          </span>
          <div className="flex items-center gap-4">
            {accessRole === 'publik' ? (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="text-slate-500 hover:text-slate-900 hover:underline cursor-pointer"
              >
                Masuk Petugas / Admin
              </button>
            ) : (
              <button
                type="button"
                onClick={handleLockSession}
                className="text-amber-700 hover:text-amber-900 font-medium hover:underline cursor-pointer"
              >
                Keluar ke Mode Publik
              </button>
            )}
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="text-slate-700 hover:text-slate-900 font-medium hover:underline cursor-pointer"
            >
              Unduh Rekapitulasi PDF
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
