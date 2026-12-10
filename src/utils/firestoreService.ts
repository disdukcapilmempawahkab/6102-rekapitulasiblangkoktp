import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  Unsubscribe,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, BOOTSTRAP_ADMIN_EMAIL, db } from '../firebase';
import {
  AccessRole,
  AmprahRecord,
  AppSettings,
  AuditLogEntry,
  GrantStockRecord,
  PrintRecord,
  SecurityConfig,
  StaffInvite,
  StaffRole,
} from '../types/ktp';
import { emptyStatusCounts, sumStatusCounts } from './csvParser';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// ============================================================================
// BLUEPRINT-SYNCHRONIZED SANITIZERS & ID HELPERS
// ============================================================================
export function toEmailKey(email: string): string {
  return email
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '_')
    .slice(0, 128);
}

export function sanitizeFirestoreId(raw: string, prefix = 'doc'): string {
  const cleaned = raw
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 128);
  if (cleaned.length > 0) return cleaned;
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

function clampStr(val: unknown, maxLen: number, fallback = ''): string {
  const s = typeof val === 'string' ? val : fallback;
  return s.slice(0, maxLen);
}

function clampDate(val: unknown): string {
  const s = typeof val === 'string' ? val.trim() : '';
  if (/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(s)) return s;
  return new Date().toISOString().slice(0, 10);
}

function clampInt(val: unknown, min: number, max: number): number {
  const n = Math.trunc(Number(val) || 0);
  return Math.min(max, Math.max(min, n));
}

function formatTimestampField(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toLocaleString('id-ID');
  }
  if (typeof val === 'string') return val;
  return '';
}

// ============================================================================
// PAYLOAD BUILDERS (Strictly aligned with firebase-blueprint.json & rules)
// ============================================================================
function buildAppConfigPayload(
  settings: AppSettings,
  isSampleMode: boolean,
  uid: string
) {
  return {
    googleSheetUrl: clampStr(settings.googleSheetUrl, 1000),
    lastSyncedAt: settings.lastSyncedAt
      ? clampStr(settings.lastSyncedAt, 80)
      : null,
    kopPemerintah: clampStr(settings.kopPemerintah, 150),
    namaInstansi: clampStr(settings.namaInstansi, 150),
    alamatInstansi: clampStr(settings.alamatInstansi, 250),
    kontakInstansi: clampStr(settings.kontakInstansi, 250),
    logoDataUrl: settings.logoDataUrl
      ? clampStr(settings.logoDataUrl, 250000)
      : null,
    jabatanKepalaDinas: clampStr(settings.jabatanKepalaDinas, 200),
    namaKepalaDinas: clampStr(settings.namaKepalaDinas, 150),
    pangkatKepalaDinas: clampStr(settings.pangkatKepalaDinas, 150),
    nipKepalaDinas: clampStr(settings.nipKepalaDinas, 80),
    tampilkanPengelolaDiPdf: settings.tampilkanPengelolaDiPdf !== false,
    jabatanPengelolaBlangko: clampStr(settings.jabatanPengelolaBlangko, 200),
    namaPengelolaBlangko: clampStr(settings.namaPengelolaBlangko, 150),
    pangkatPengelolaBlangko: clampStr(settings.pangkatPengelolaBlangko, 150),
    nipPengelolaBlangko: clampStr(settings.nipPengelolaBlangko, 80),
    ambangBatasMeja: clampInt(settings.ambangBatasMeja, 1, 100000),
    ambangBatasGudang: clampInt(settings.ambangBatasGudang, 1, 10000000),
    isSampleMode: Boolean(isSampleMode),
    isPublic: true,
    updatedAt: serverTimestamp(),
    updatedByUid: clampStr(uid, 128),
  };
}

function buildGrantFields(grant: Omit<GrantStockRecord, 'id'>) {
  return {
    tanggal: clampDate(grant.tanggal),
    sumber: clampStr(grant.sumber.trim() || 'Hibah Kemendagri', 200),
    nomorBeritaAcara: clampStr(grant.nomorBeritaAcara, 120),
    jumlah: clampInt(grant.jumlah, 1, 10000000),
    catatan: clampStr(grant.catatan, 300),
    isPublic: true,
    updatedAt: serverTimestamp(),
  };
}

function buildAmprahFields(amprah: Omit<AmprahRecord, 'id'>) {
  return {
    tanggal: clampDate(amprah.tanggal),
    operatorNama: clampStr(amprah.operatorNama.trim() || 'Operator', 120),
    jumlah: clampInt(amprah.jumlah, 1, 100000),
    catatan: clampStr(amprah.catatan, 300),
    isPublic: true,
    updatedAt: serverTimestamp(),
  };
}

function buildPrintRecordFields(rec: PrintRecord) {
  const counts = {
    ...emptyStatusCounts(),
    perekamanBaru: clampInt(rec.counts?.perekamanBaru, 0, 100000),
    ktpHilang: clampInt(rec.counts?.ktpHilang, 0, 100000),
    perubahanData: clampInt(rec.counts?.perubahanData, 0, 100000),
    gantiFoto: clampInt(rec.counts?.gantiFoto, 0, 100000),
    gantiTandaTangan: clampInt(rec.counts?.gantiTandaTangan, 0, 100000),
    ktpRusak: clampInt(rec.counts?.ktpRusak, 0, 100000),
    cetakLuarDomisili: clampInt(rec.counts?.cetakLuarDomisili, 0, 100000),
  };
  const kategoriSum = sumStatusCounts(counts);
  const berhasil = clampInt(rec.berhasil, 0, 100000);
  const gagal = clampInt(rec.gagal, 0, 100000);
  const totalCetak = clampInt(
    rec.totalCetak > 0 ? rec.totalCetak : kategoriSum || berhasil + gagal,
    0,
    100000
  );

  return {
    publicFields: {
      timestamp: clampStr(rec.timestamp, 60),
      hasEmail: Boolean(rec.email && rec.email.trim().length > 0),
      tanggalCetak: clampDate(rec.tanggalCetak),
      lokasiPelayanan: clampStr(rec.lokasiPelayanan, 150),
      operatorNama: clampStr(rec.operatorNama.trim() || 'Operator', 120),
      counts,
      berhasil,
      gagal,
      totalCetak,
      isPublic: true,
      updatedAt: serverTimestamp(),
    },
    privateFields: {
      email: clampStr(rec.email, 160),
      updatedAt: serverTimestamp(),
    },
  };
}

// ============================================================================
// AUTH / ROLE RESOLUTION
// ============================================================================
export interface CloudRoleResolution {
  role: AccessRole;
  operatorNama: string;
  unregisteredEmail?: string;
}

export async function resolveCloudRoleForUser(
  user: User | null
): Promise<CloudRoleResolution> {
  if (!user || !user.email || !user.emailVerified) {
    return { role: 'publik', operatorNama: '' };
  }

  const normalizedEmail = user.email.trim().toLowerCase();
  if (normalizedEmail === BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) {
    return { role: 'admin', operatorNama: '' };
  }

  try {
    const adminSnap = await getDoc(doc(db, 'admins', user.uid));
    if (adminSnap.exists()) {
      return { role: 'admin', operatorNama: '' };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `admins/${user.uid}`);
  }

  const emailKey = toEmailKey(normalizedEmail);
  try {
    const inviteSnap = await getDoc(doc(db, 'staff_invites', emailKey));
    if (inviteSnap.exists()) {
      const data = inviteSnap.data() as {
        role?: StaffRole;
        active?: boolean;
        operatorNama?: string;
      };
      if (
        data.active === true &&
        (data.role === 'admin' ||
          data.role === 'petugas_gudang' ||
          data.role === 'operator')
      ) {
        return {
          role: data.role,
          operatorNama: data.operatorNama || '',
        };
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `staff_invites/${emailKey}`);
  }

  return {
    role: 'publik',
    operatorNama: '',
    unregisteredEmail: user.email,
  };
}

// ============================================================================
// REAL-TIME SUBSCRIPTIONS (Bounded with limit(), cleaned up via unsubscribe)
// ============================================================================
export function subscribePublicAppConfig(
  onData: (
    data: { settings: Partial<AppSettings>; isSampleMode: boolean } | null
  ) => void
): Unsubscribe {
  const path = 'app_config/public';
  return onSnapshot(
    doc(db, 'app_config', 'public'),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const d = snap.data();
      onData({
        isSampleMode: Boolean(d.isSampleMode),
        settings: {
          googleSheetUrl: typeof d.googleSheetUrl === 'string' ? d.googleSheetUrl : '',
          lastSyncedAt: typeof d.lastSyncedAt === 'string' ? d.lastSyncedAt : null,
          kopPemerintah: typeof d.kopPemerintah === 'string' ? d.kopPemerintah : undefined,
          namaInstansi: typeof d.namaInstansi === 'string' ? d.namaInstansi : undefined,
          alamatInstansi: typeof d.alamatInstansi === 'string' ? d.alamatInstansi : undefined,
          kontakInstansi: typeof d.kontakInstansi === 'string' ? d.kontakInstansi : undefined,
          logoDataUrl: typeof d.logoDataUrl === 'string' ? d.logoDataUrl : null,
          jabatanKepalaDinas:
            typeof d.jabatanKepalaDinas === 'string' ? d.jabatanKepalaDinas : undefined,
          namaKepalaDinas:
            typeof d.namaKepalaDinas === 'string' ? d.namaKepalaDinas : undefined,
          pangkatKepalaDinas:
            typeof d.pangkatKepalaDinas === 'string' ? d.pangkatKepalaDinas : undefined,
          nipKepalaDinas:
            typeof d.nipKepalaDinas === 'string' ? d.nipKepalaDinas : undefined,
          tampilkanPengelolaDiPdf:
            typeof d.tampilkanPengelolaDiPdf === 'boolean'
              ? d.tampilkanPengelolaDiPdf
              : true,
          jabatanPengelolaBlangko:
            typeof d.jabatanPengelolaBlangko === 'string'
              ? d.jabatanPengelolaBlangko
              : undefined,
          namaPengelolaBlangko:
            typeof d.namaPengelolaBlangko === 'string' ? d.namaPengelolaBlangko : undefined,
          pangkatPengelolaBlangko:
            typeof d.pangkatPengelolaBlangko === 'string'
              ? d.pangkatPengelolaBlangko
              : undefined,
          nipPengelolaBlangko:
            typeof d.nipPengelolaBlangko === 'string' ? d.nipPengelolaBlangko : undefined,
          ambangBatasMeja:
            typeof d.ambangBatasMeja === 'number' ? d.ambangBatasMeja : 25,
          ambangBatasGudang:
            typeof d.ambangBatasGudang === 'number' ? d.ambangBatasGudang : 2000,
        },
      });
    },
    (error) => handleFirestoreError(error, OperationType.GET, path)
  );
}

export function subscribePublicGrants(
  onData: (grants: GrantStockRecord[]) => void
): Unsubscribe {
  const path = 'grants';
  const q = query(
    collection(db, path),
    where('isPublic', '==', true),
    limit(500)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: GrantStockRecord[] = snap.docs.map((d) => {
        const raw = d.data();
        return {
          id: d.id,
          tanggal: String(raw.tanggal || ''),
          sumber: String(raw.sumber || ''),
          nomorBeritaAcara: String(raw.nomorBeritaAcara || ''),
          jumlah: Number(raw.jumlah) || 0,
          catatan: String(raw.catatan || ''),
        };
      });
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function subscribePublicAmprah(
  onData: (amprah: AmprahRecord[]) => void
): Unsubscribe {
  const path = 'amprah';
  const q = query(
    collection(db, path),
    where('isPublic', '==', true),
    limit(1000)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: AmprahRecord[] = snap.docs.map((d) => {
        const raw = d.data();
        return {
          id: d.id,
          tanggal: String(raw.tanggal || ''),
          operatorNama: String(raw.operatorNama || ''),
          jumlah: Number(raw.jumlah) || 0,
          catatan: String(raw.catatan || ''),
        };
      });
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function subscribePublicPrintRecords(
  onData: (records: PrintRecord[]) => void
): Unsubscribe {
  const path = 'print_records';
  const q = query(
    collection(db, path),
    where('isPublic', '==', true),
    limit(2000)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: PrintRecord[] = snap.docs.map((d) => {
        const raw = d.data();
        return {
          id: d.id,
          timestamp: String(raw.timestamp || ''),
          email: raw.hasEmail ? 'Terverifikasi Email' : '',
          tanggalCetak: String(raw.tanggalCetak || ''),
          lokasiPelayanan: String(raw.lokasiPelayanan || ''),
          operatorNama: String(raw.operatorNama || ''),
          counts: {
            ...emptyStatusCounts(),
            ...(raw.counts || {}),
          },
          berhasil: Number(raw.berhasil) || 0,
          gagal: Number(raw.gagal) || 0,
          totalCetak: Number(raw.totalCetak) || 0,
        };
      });
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function subscribeAdminPrintEmails(
  onData: (emailMap: Record<string, string>) => void
): Unsubscribe {
  const path = 'print_records_private';
  const q = query(collection(db, path), limit(2000));
  return onSnapshot(
    q,
    (snap) => {
      const map: Record<string, string> = {};
      snap.docs.forEach((d) => {
        const raw = d.data();
        if (typeof raw.email === 'string') {
          map[d.id] = raw.email;
        }
      });
      onData(map);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function subscribeStaffInvites(
  onData: (invites: StaffInvite[]) => void
): Unsubscribe {
  const path = 'staff_invites';
  const q = query(collection(db, path), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const list: StaffInvite[] = snap.docs
        .map((d) => {
          const raw = d.data();
          return {
            emailKey: d.id,
            email: String(raw.email || ''),
            displayName: String(raw.displayName || ''),
            role: (raw.role as StaffRole) || 'operator',
            operatorNama: String(raw.operatorNama || ''),
            active: raw.active !== false,
            updatedAt: formatTimestampField(raw.updatedAt),
          };
        })
        .sort((a, b) => a.email.localeCompare(b.email));
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function subscribeStaffSecurityCredentials(
  onData: (cfg: SecurityConfig | null) => void
): Unsubscribe {
  const path = 'app_security/credentials';
  return onSnapshot(
    doc(db, 'app_security', 'credentials'),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const raw = snap.data();
      onData({
        adminCredential: raw.adminCredential || null,
        petugasGudangCredential: raw.petugasGudangCredential || null,
        recoveryCredential: raw.recoveryCredential || null,
        operatorCredentials: Array.isArray(raw.operatorCredentials)
          ? raw.operatorCredentials
          : [],
      });
    },
    (error) => handleFirestoreError(error, OperationType.GET, path)
  );
}

export function subscribeAdminAuditLogs(
  onData: (logs: AuditLogEntry[]) => void
): Unsubscribe {
  const path = 'audit_logs';
  const q = query(collection(db, path), limit(250));
  return onSnapshot(
    q,
    (snap) => {
      const list: AuditLogEntry[] = snap.docs
        .map((d) => {
          const raw = d.data();
          return {
            id: d.id,
            timestamp: String(raw.timestamp || ''),
            actor: String(raw.actor || ''),
            role: (raw.role as AuditLogEntry['role']) || 'Sistem',
            action: String(raw.action || ''),
            detail: String(raw.detail || ''),
            _sortMillis:
              raw.createdAt instanceof Timestamp ? raw.createdAt.toMillis() : 0,
          };
        })
        .sort((a, b) => b._sortMillis - a._sortMillis)
        .map(({ _sortMillis: _, ...rest }) => rest);
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

// ============================================================================
// CLOUD WRITE OPERATIONS
// ============================================================================
export async function saveAppConfigToCloud(
  settings: AppSettings,
  isSampleMode: boolean,
  uid: string
): Promise<void> {
  const path = 'app_config/public';
  try {
    await setDoc(
      doc(db, 'app_config', 'public'),
      buildAppConfigPayload(settings, isSampleMode, uid)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveGrantToCloud(
  grant: GrantStockRecord,
  uid: string
): Promise<void> {
  const id = sanitizeFirestoreId(grant.id, 'grant');
  const path = `grants/${id}`;
  try {
    await setDoc(doc(db, 'grants', id), {
      ...buildGrantFields(grant),
      createdByUid: clampStr(uid, 128),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteGrantFromCloud(id: string): Promise<void> {
  const safeId = sanitizeFirestoreId(id, 'grant');
  const path = `grants/${safeId}`;
  try {
    await deleteDoc(doc(db, 'grants', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveAmprahToCloud(
  amprah: AmprahRecord,
  uid: string
): Promise<void> {
  const id = sanitizeFirestoreId(amprah.id, 'amprah');
  const path = `amprah/${id}`;
  try {
    await setDoc(doc(db, 'amprah', id), {
      ...buildAmprahFields(amprah),
      createdByUid: clampStr(uid, 128),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteAmprahFromCloud(id: string): Promise<void> {
  const safeId = sanitizeFirestoreId(id, 'amprah');
  const path = `amprah/${safeId}`;
  try {
    await deleteDoc(doc(db, 'amprah', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveSinglePrintRecordToCloud(
  rec: PrintRecord,
  uid: string
): Promise<void> {
  const id = sanitizeFirestoreId(rec.id, 'rec');
  const path = `print_records/${id}`;
  const { publicFields, privateFields } = buildPrintRecordFields(rec);
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'print_records', id), {
      ...publicFields,
      createdByUid: clampStr(uid, 128),
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'print_records_private', id), {
      ...privateFields,
      createdByUid: clampStr(uid, 128),
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deletePrintRecordFromCloud(id: string): Promise<void> {
  const safeId = sanitizeFirestoreId(id, 'rec');
  const path = `print_records/${safeId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'print_records', safeId));
    batch.delete(doc(db, 'print_records_private', safeId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncPrintRecordsToCloud(
  records: PrintRecord[],
  mode: 'replace' | 'append',
  uid: string
): Promise<void> {
  const path = 'print_records';
  try {
    const existingSnap = await getDocs(
      query(
        collection(db, 'print_records'),
        where('isPublic', '==', true),
        limit(2000)
      )
    );
    const existingIds = new Set(existingSnap.docs.map((d) => d.id));
    const existingPrivateSnap = await getDocs(
      query(collection(db, 'print_records_private'), limit(2000))
    );
    const existingPrivateIds = new Set(existingPrivateSnap.docs.map((d) => d.id));

    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
    const incomingIds = new Set<string>();

    for (const rec of records) {
      const id = sanitizeFirestoreId(rec.id, 'rec');
      incomingIds.add(id);
      const { publicFields, privateFields } = buildPrintRecordFields(rec);

      ops.push((batch) => {
        if (existingIds.has(id)) {
          batch.update(doc(db, 'print_records', id), publicFields);
        } else {
          batch.set(doc(db, 'print_records', id), {
            ...publicFields,
            createdByUid: clampStr(uid, 128),
            createdAt: serverTimestamp(),
          });
        }

        if (existingPrivateIds.has(id)) {
          batch.update(doc(db, 'print_records_private', id), privateFields);
        } else {
          batch.set(doc(db, 'print_records_private', id), {
            ...privateFields,
            createdByUid: clampStr(uid, 128),
            createdAt: serverTimestamp(),
          });
        }
      });
    }

    if (mode === 'replace') {
      existingIds.forEach((oldId) => {
        if (!incomingIds.has(oldId)) {
          ops.push((batch) => {
            batch.delete(doc(db, 'print_records', oldId));
            if (existingPrivateIds.has(oldId)) {
              batch.delete(doc(db, 'print_records_private', oldId));
            }
          });
        }
      });
    }

    // Commit in safe chunks (max 150 record ops => <= 300 Firestore writes per batch)
    const CHUNK_SIZE = 150;
    for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      ops.slice(i, i + CHUNK_SIZE).forEach((apply) => apply(batch));
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function clearAllOperationalDataInCloud(
  settings: AppSettings,
  uid: string
): Promise<void> {
  const path = 'print_records';
  try {
    const [prSnap, prPrivSnap, grSnap, ampSnap] = await Promise.all([
      getDocs(
        query(
          collection(db, 'print_records'),
          where('isPublic', '==', true),
          limit(2000)
        )
      ),
      getDocs(query(collection(db, 'print_records_private'), limit(2000))),
      getDocs(
        query(
          collection(db, 'grants'),
          where('isPublic', '==', true),
          limit(500)
        )
      ),
      getDocs(
        query(
          collection(db, 'amprah'),
          where('isPublic', '==', true),
          limit(1000)
        )
      ),
    ]);

    const refs = [
      ...prSnap.docs.map((d) => d.ref),
      ...prPrivSnap.docs.map((d) => d.ref),
      ...grSnap.docs.map((d) => d.ref),
      ...ampSnap.docs.map((d) => d.ref),
    ];

    const CHUNK_SIZE = 350;
    for (let i = 0; i < refs.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      refs.slice(i, i + CHUNK_SIZE).forEach((ref) => batch.delete(ref));
      await batch.commit();
    }

    await saveAppConfigToCloud(settings, false, uid);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function seedCloudDataset(params: {
  settings: AppSettings;
  grants: GrantStockRecord[];
  amprahList: AmprahRecord[];
  printRecords: PrintRecord[];
  isSampleMode: boolean;
  uid: string;
}): Promise<void> {
  const { settings, grants, amprahList, printRecords, isSampleMode, uid } = params;
  try {
    await saveAppConfigToCloud(settings, isSampleMode, uid);
    await syncPrintRecordsToCloud(printRecords, 'replace', uid);

    const [grSnap, ampSnap] = await Promise.all([
      getDocs(
        query(
          collection(db, 'grants'),
          where('isPublic', '==', true),
          limit(500)
        )
      ),
      getDocs(
        query(
          collection(db, 'amprah'),
          where('isPublic', '==', true),
          limit(1000)
        )
      ),
    ]);
    const existingGrantIds = new Set(grSnap.docs.map((d) => d.id));
    const existingAmprahIds = new Set(ampSnap.docs.map((d) => d.id));

    const batch = writeBatch(db);
    const nextGrantIds = new Set<string>();
    for (const g of grants) {
      const id = sanitizeFirestoreId(g.id, 'grant');
      nextGrantIds.add(id);
      if (existingGrantIds.has(id)) {
        batch.update(doc(db, 'grants', id), buildGrantFields(g));
      } else {
        batch.set(doc(db, 'grants', id), {
          ...buildGrantFields(g),
          createdByUid: clampStr(uid, 128),
          createdAt: serverTimestamp(),
        });
      }
    }
    existingGrantIds.forEach((oldId) => {
      if (!nextGrantIds.has(oldId)) batch.delete(doc(db, 'grants', oldId));
    });

    const nextAmprahIds = new Set<string>();
    for (const a of amprahList) {
      const id = sanitizeFirestoreId(a.id, 'amprah');
      nextAmprahIds.add(id);
      if (existingAmprahIds.has(id)) {
        batch.update(doc(db, 'amprah', id), buildAmprahFields(a));
      } else {
        batch.set(doc(db, 'amprah', id), {
          ...buildAmprahFields(a),
          createdByUid: clampStr(uid, 128),
          createdAt: serverTimestamp(),
        });
      }
    }
    existingAmprahIds.forEach((oldId) => {
      if (!nextAmprahIds.has(oldId)) batch.delete(doc(db, 'amprah', oldId));
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'app_config/public');
  }
}

export async function saveStaffInviteToCloud(
  invite: Omit<StaffInvite, 'emailKey' | 'updatedAt'>,
  uid: string
): Promise<void> {
  const email = invite.email.trim().toLowerCase();
  const emailKey = toEmailKey(email);
  const path = `staff_invites/${emailKey}`;
  try {
    const ref = doc(db, 'staff_invites', emailKey);
    const existing = await getDoc(ref);
    const sharedFields = {
      email: clampStr(email, 160),
      displayName: clampStr(invite.displayName.trim(), 120),
      role: invite.role,
      operatorNama: clampStr(invite.operatorNama.trim(), 120),
      active: Boolean(invite.active),
      updatedAt: serverTimestamp(),
      updatedByUid: clampStr(uid, 128),
    };
    if (existing.exists()) {
      await updateDoc(ref, sharedFields);
    } else {
      await setDoc(ref, {
        ...sharedFields,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteStaffInviteFromCloud(emailKey: string): Promise<void> {
  const safeKey = sanitizeFirestoreId(emailKey, 'staff');
  const path = `staff_invites/${safeKey}`;
  try {
    await deleteDoc(doc(db, 'staff_invites', safeKey));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveSecurityConfigToCloud(
  cfg: SecurityConfig,
  uid: string
): Promise<void> {
  const path = 'app_security/credentials';
  try {
    await setDoc(doc(db, 'app_security', 'credentials'), {
      adminCredential: cfg.adminCredential || null,
      petugasGudangCredential: cfg.petugasGudangCredential || null,
      recoveryCredential: cfg.recoveryCredential || null,
      operatorCredentials: (cfg.operatorCredentials || []).slice(0, 100),
      updatedAt: serverTimestamp(),
      updatedByUid: clampStr(uid, 128),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveAuditLogToCloud(
  entry: AuditLogEntry,
  uid: string
): Promise<void> {
  const id = sanitizeFirestoreId(entry.id, 'audit');
  const path = `audit_logs/${id}`;
  try {
    await setDoc(doc(db, 'audit_logs', id), {
      timestamp: clampStr(entry.timestamp || new Date().toLocaleString('id-ID'), 60),
      actor: clampStr(entry.actor || 'Sistem', 120),
      role: entry.role,
      action: clampStr(entry.action, 120),
      detail: clampStr(entry.detail, 400),
      actorUid: clampStr(uid, 128),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
