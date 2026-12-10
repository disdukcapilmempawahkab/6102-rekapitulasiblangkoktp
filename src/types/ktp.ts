export type PrintStatusKey =
  | 'perekamanBaru'
  | 'ktpHilang'
  | 'perubahanData'
  | 'gantiFoto'
  | 'gantiTandaTangan'
  | 'ktpRusak'
  | 'cetakLuarDomisili';

export interface PrintStatusMeta {
  key: PrintStatusKey;
  label: string;
  shortLabel: string;
  color: string;
  headerAliases: string[];
}

export const PRINT_STATUS_LIST: PrintStatusMeta[] = [
  {
    key: 'perekamanBaru',
    label: 'Perekaman Baru',
    shortLabel: 'Rekam Baru',
    color: '#1d4ed8', // Civic blue
    headerAliases: ['perekaman baru', 'rekam baru', 'prr', 'pemula'],
  },
  {
    key: 'ktpHilang',
    label: 'KTP Hilang',
    shortLabel: 'Hilang',
    color: '#0284c7', // Sky blue
    headerAliases: ['ktp hilang', 'hilang', 'kehilangan'],
  },
  {
    key: 'perubahanData',
    label: 'Perubahan Data',
    shortLabel: 'Ubah Data',
    color: '#0f766e', // Teal
    headerAliases: ['perubahan data', 'ubah data', 'perubahan'],
  },
  {
    key: 'gantiFoto',
    label: 'Ganti Foto',
    shortLabel: 'Ganti Foto',
    color: '#4338ca', // Indigo
    headerAliases: ['ganti foto', 'ubah foto', 'foto'],
  },
  {
    key: 'gantiTandaTangan',
    label: 'Ganti Tanda Tangan',
    shortLabel: 'Ganti TTD',
    color: '#6d28d9', // Violet
    headerAliases: ['ganti tanda tangan', 'ganti ttd', 'tanda tangan', 'ttd'],
  },
  {
    key: 'ktpRusak',
    label: 'KTP Rusak',
    shortLabel: 'Rusak',
    color: '#d97706', // Amber
    headerAliases: ['ktp rusak', 'rusak', 'gagal cetak'],
  },
  {
    key: 'cetakLuarDomisili',
    label: 'Luar Domisili',
    shortLabel: 'Luar Domisili',
    color: '#475569', // Slate
    headerAliases: ['luar domisili', 'cetak luar domisili', 'numpang cetak'],
  },
];

export type StatusCounts = Record<PrintStatusKey, number>;

export interface PrintRecord {
  id: string;
  timestamp: string;
  email: string;
  tanggalCetak: string; // YYYY-MM-DD
  lokasiPelayanan: string;
  operatorNama: string;
  counts: StatusCounts;
  berhasil: number;
  gagal: number;
  totalCetak: number;
}

export interface GrantStockRecord {
  id: string;
  tanggal: string; // YYYY-MM-DD
  sumber: string;
  nomorBeritaAcara: string;
  jumlah: number;
  catatan: string;
}

export interface AmprahRecord {
  id: string;
  tanggal: string; // YYYY-MM-DD
  operatorNama: string;
  jumlah: number;
  catatan: string;
}

export interface EncryptedCredential {
  salt: string; // base64/hex random 16-byte salt
  hash: string; // PBKDF2-SHA256 hex digest
  updatedAt: string;
}

export interface OperatorCredential {
  operatorKey: string;
  operatorNama: string;
  credential: EncryptedCredential;
}

export interface SecurityConfig {
  adminCredential: EncryptedCredential | null;
  petugasGudangCredential: EncryptedCredential | null;
  recoveryCredential?: EncryptedCredential | null;
  operatorCredentials: OperatorCredential[];
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actor: string;
  role: 'Admin' | 'Petugas Gudang' | 'Operator' | 'Sistem';
  action: string;
  detail: string;
}

export type StaffRole = 'admin' | 'petugas_gudang' | 'operator';

export interface StaffInvite {
  emailKey: string;
  email: string;
  displayName: string;
  role: StaffRole;
  operatorNama: string;
  active: boolean;
  updatedAt?: string;
}

export type AccessRole = 'publik' | StaffRole;

export interface AppSettings {
  googleSheetUrl: string;
  lastSyncedAt: string | null;
  kopPemerintah: string;
  namaInstansi: string;
  alamatInstansi: string;
  kontakInstansi: string;
  logoDataUrl: string | null;
  jabatanKepalaDinas: string;
  namaKepalaDinas: string;
  pangkatKepalaDinas: string;
  nipKepalaDinas: string;
  tampilkanPengelolaDiPdf: boolean;
  jabatanPengelolaBlangko: string;
  namaPengelolaBlangko: string;
  pangkatPengelolaBlangko: string;
  nipPengelolaBlangko: string;
  ambangBatasMeja: number;
  ambangBatasGudang: number;
}

export type DatePresetKey =
  | 'minggu-ini'
  | 'minggu-lalu'
  | 'bulan-ini'
  | 'semua'
  | 'kustom';

export type ActiveTab =
  | 'ringkasan'
  | 'rekap-periode'
  | 'stok-operator'
  | 'data-sumber';
