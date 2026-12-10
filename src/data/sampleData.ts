import {
  AmprahRecord,
  AppSettings,
  GrantStockRecord,
  PrintRecord,
} from '../types/ktp';
import { sumStatusCounts } from '../utils/csvParser';

export const DEFAULT_LOGO_PATH =
  './assets/aistudio/Logo_KabupatenMempawah__Original__cd865fc0.png';

export const DEFAULT_SETTINGS: AppSettings = {
  googleSheetUrl: '',
  lastSyncedAt: null,
  kopPemerintah: 'PEMERINTAH KABUPATEN MEMPAWAH',
  namaInstansi: 'DINAS KEPENDUDUKAN DAN PENCATATAN SIPIL',
  alamatInstansi: 'Jalan Raden Kusno Provinsi Kalimantan Barat',
  kontakInstansi:
    'Telp. (0561) 691131, Email: disdukcapilmpwh6102@gmail.com, Kode Pos: 78912',
  logoDataUrl: null,
  jabatanKepalaDinas:
    'Kepala Dinas Kependudukan dan Pencatatan Sipil Kabupaten Mempawah',
  namaKepalaDinas: '........................................',
  pangkatKepalaDinas: '',
  nipKepalaDinas: 'NIP. ........................................',
  tampilkanPengelolaDiPdf: true,
  jabatanPengelolaBlangko: 'Pengelola Persediaan Blangko KTP-el',
  namaPengelolaBlangko: '........................................',
  pangkatPengelolaBlangko: '',
  nipPengelolaBlangko: 'NIP. ........................................',
  ambangBatasMeja: 25,
  ambangBatasGudang: 2000,
};

export const SAMPLE_GRANTS: GrantStockRecord[] = [
  {
    id: 'hibah-sample-1',
    tanggal: '2026-11-02',
    sumber: 'Hibah Ditjen Dukcapil Kemendagri RI (Tahap IV)',
    nomorBeritaAcara: '470/1428/BA-BLG/DUKCAPIL',
    jumlah: 22000,
    catatan: 'Disimpan di Ruang Khusus Penyimpanan Blangko KTP-el Disdukcapil Kab. Mempawah',
  },
];

export const SAMPLE_AMPRAH: AmprahRecord[] = [
  {
    id: 'amp-1',
    tanggal: '2026-11-16',
    operatorNama: 'Rizky Pratama',
    jumlah: 500,
    catatan: 'Pengambilan awal minggu ke-3 November',
  },
  {
    id: 'amp-2',
    tanggal: '2026-11-16',
    operatorNama: 'Siti Rahmawati',
    jumlah: 500,
    catatan: 'Amprah loket pelayanan MPP Mempawah',
  },
  {
    id: 'amp-3',
    tanggal: '2026-11-16',
    operatorNama: 'Hendra Wijaya',
    jumlah: 400,
    catatan: 'Pelayanan keliling & kecamatan Sungai Pinyuh',
  },
  {
    id: 'amp-4',
    tanggal: '2026-11-16',
    operatorNama: 'Dewi Lestari',
    jumlah: 450,
    catatan: 'Amprah loket induk Disdukcapil',
  },
  {
    id: 'amp-5',
    tanggal: '2026-12-03',
    operatorNama: 'Siti Rahmawati',
    jumlah: 500,
    catatan: 'Amprah ulang laci meja tersisa tipis',
  },
];

function makeRecord(
  id: string,
  tanggalCetak: string,
  operatorNama: string,
  email: string,
  lokasiPelayanan: string,
  counts: PrintRecord['counts']
): PrintRecord {
  const totalCetak = sumStatusCounts(counts);
  const gagal = Math.min(totalCetak, counts.ktpRusak);
  const berhasil = totalCetak - gagal;
  return {
    id,
    timestamp: `${tanggalCetak} 15:45:00`,
    email,
    tanggalCetak,
    lokasiPelayanan,
    operatorNama,
    counts,
    berhasil,
    gagal,
    totalCetak,
  };
}

// Note: Rizky Pratama prints 490 total out of 500 taken -> leaves 10 keping in desk drawer!
export const SAMPLE_PRINT_RECORDS: PrintRecord[] = [
  // Minggu 16-20 Nov 2026
  makeRecord('sr-1', '2026-11-16', 'Rizky Pratama', 'rizky.opt@mempawah.go.id', 'Kantor Disdukcapil Mempawah', {
    perekamanBaru: 18, ktpHilang: 6, perubahanData: 12, gantiFoto: 3, gantiTandaTangan: 1, ktpRusak: 2, cetakLuarDomisili: 4,
  }),
  makeRecord('sr-2', '2026-11-16', 'Siti Rahmawati', 'siti.opt@mempawah.go.id', 'Mal Pelayanan Publik (MPP)', {
    perekamanBaru: 22, ktpHilang: 8, perubahanData: 14, gantiFoto: 4, gantiTandaTangan: 2, ktpRusak: 1, cetakLuarDomisili: 6,
  }),
  makeRecord('sr-3', '2026-11-17', 'Hendra Wijaya', 'hendra.opt@mempawah.go.id', 'Kecamatan Sungai Pinyuh', {
    perekamanBaru: 15, ktpHilang: 4, perubahanData: 9, gantiFoto: 2, gantiTandaTangan: 1, ktpRusak: 2, cetakLuarDomisili: 2,
  }),
  makeRecord('sr-4', '2026-11-18', 'Dewi Lestari', 'dewi.opt@mempawah.go.id', 'Kantor Disdukcapil Mempawah', {
    perekamanBaru: 19, ktpHilang: 5, perubahanData: 11, gantiFoto: 3, gantiTandaTangan: 1, ktpRusak: 1, cetakLuarDomisili: 3,
  }),
  makeRecord('sr-5', '2026-11-19', 'Rizky Pratama', 'rizky.opt@mempawah.go.id', 'Kantor Disdukcapil Mempawah', {
    perekamanBaru: 20, ktpHilang: 5, perubahanData: 10, gantiFoto: 2, gantiTandaTangan: 1, ktpRusak: 1, cetakLuarDomisili: 3,
  }),
  makeRecord('sr-6', '2026-11-20', 'Siti Rahmawati', 'siti.opt@mempawah.go.id', 'Mal Pelayanan Publik (MPP)', {
    perekamanBaru: 24, ktpHilang: 7, perubahanData: 15, gantiFoto: 4, gantiTandaTangan: 2, ktpRusak: 2, cetakLuarDomisili: 5,
  }),

  // Minggu 23-27 Nov 2026
  makeRecord('sr-7', '2026-11-23', 'Rizky Pratama', 'rizky.opt@mempawah.go.id', 'Kantor Disdukcapil Mempawah', {
    perekamanBaru: 25, ktpHilang: 8, perubahanData: 16, gantiFoto: 4, gantiTandaTangan: 2, ktpRusak: 2, cetakLuarDomisili: 5,
  }),
  makeRecord('sr-8', '2026-11-24', 'Siti Rahmawati', 'siti.opt@mempawah.go.id', 'Mal Pelayanan Publik (MPP)', {
    perekamanBaru: 30, ktpHilang: 9, perubahanData: 18, gantiFoto: 5, gantiTandaTangan: 2, ktpRusak: 2, cetakLuarDomisili: 6,
  }),
  makeRecord('sr-9', '2026-11-25', 'Hendra Wijaya', 'hendra.opt@mempawah.go.id', 'Kecamatan Sungai Pinyuh', {
    perekamanBaru: 21, ktpHilang: 6, perubahanData: 12, gantiFoto: 3, gantiTandaTangan: 1, ktpRusak: 1, cetakLuarDomisili: 4,
  }),
  makeRecord('sr-10', '2026-11-26', 'Dewi Lestari', 'dewi.opt@mempawah.go.id', 'Kantor Disdukcapil Mempawah', {
    perekamanBaru: 22, ktpHilang: 7, perubahanData: 14, gantiFoto: 3, gantiTandaTangan: 1, ktpRusak: 2, cetakLuarDomisili: 4,
  }),
  makeRecord('sr-11', '2026-11-27', 'Rizky Pratama', 'rizky.opt@mempawah.go.id', 'Kantor Disdukcapil Mempawah', {
    perekamanBaru: 24, ktpHilang: 7, perubahanData: 14, gantiFoto: 3, gantiTandaTangan: 2, ktpRusak: 1, cetakLuarDomisili: 4,
  }),

  // Minggu 30 Nov - 4 Des 2026
  makeRecord('sr-12', '2026-11-30', 'Siti Rahmawati', 'siti.opt@mempawah.go.id', 'Mal Pelayanan Publik (MPP)', {
    perekamanBaru: 28, ktpHilang: 8, perubahanData: 17, gantiFoto: 4, gantiTandaTangan: 2, ktpRusak: 2, cetakLuarDomisili: 5,
  }),
  makeRecord('sr-13', '2026-12-01', 'Rizky Pratama', 'rizky.opt@mempawah.go.id', 'Kantor Disdukcapil Mempawah', {
    perekamanBaru: 26, ktpHilang: 9, perubahanData: 18, gantiFoto: 4, gantiTandaTangan: 2, ktpRusak: 2, cetakLuarDomisili: 6,
  }),
  makeRecord('sr-14', '2026-12-02', 'Siti Rahmawati', 'siti.opt@mempawah.go.id', 'Mal Pelayanan Publik (MPP)', {
    perekamanBaru: 32, ktpHilang: 10, perubahanData: 19, gantiFoto: 5, gantiTandaTangan: 2, ktpRusak: 3, cetakLuarDomisili: 7,
  }),
  makeRecord('sr-15', '2026-12-03', 'Hendra Wijaya', 'hendra.opt@mempawah.go.id', 'Kecamatan Jongkat / Siantan', {
    perekamanBaru: 20, ktpHilang: 5, perubahanData: 11, gantiFoto: 2, gantiTandaTangan: 1, ktpRusak: 1, cetakLuarDomisili: 3,
  }),
  makeRecord('sr-16', '2026-12-04', 'Dewi Lestari', 'dewi.opt@mempawah.go.id', 'Kantor Disdukcapil Mempawah', {
    perekamanBaru: 24, ktpHilang: 6, perubahanData: 13, gantiFoto: 3, gantiTandaTangan: 1, ktpRusak: 2, cetakLuarDomisili: 4,
  }),

  // Minggu Berjalan: Senin 7 Des - Selasa 8 Des 2026 (2026-12-07 & 2026-12-08)
  makeRecord('sr-17', '2026-12-07', 'Rizky Pratama', 'rizky.opt@mempawah.go.id', 'Kantor Disdukcapil Mempawah', {
    perekamanBaru: 38, ktpHilang: 14, perubahanData: 26, gantiFoto: 7, gantiTandaTangan: 4, ktpRusak: 3, cetakLuarDomisili: 11,
  }),
  makeRecord('sr-18', '2026-12-07', 'Siti Rahmawati', 'siti.opt@mempawah.go.id', 'Mal Pelayanan Publik (MPP)', {
    perekamanBaru: 29, ktpHilang: 9, perubahanData: 18, gantiFoto: 5, gantiTandaTangan: 2, ktpRusak: 2, cetakLuarDomisili: 6,
  }),
  makeRecord('sr-19', '2026-12-07', 'Hendra Wijaya', 'hendra.opt@mempawah.go.id', 'Kecamatan Sungai Pinyuh', {
    perekamanBaru: 19, ktpHilang: 5, perubahanData: 11, gantiFoto: 3, gantiTandaTangan: 1, ktpRusak: 1, cetakLuarDomisili: 3,
  }),
  makeRecord('sr-20', '2026-12-08', 'Rizky Pratama', 'rizky.opt@mempawah.go.id', 'Kantor Disdukcapil Mempawah', {
    perekamanBaru: 44, ktpHilang: 16, perubahanData: 28, gantiFoto: 8, gantiTandaTangan: 3, ktpRusak: 4, cetakLuarDomisili: 12,
  }),
  makeRecord('sr-21', '2026-12-08', 'Siti Rahmawati', 'siti.opt@mempawah.go.id', 'Mal Pelayanan Publik (MPP)', {
    perekamanBaru: 31, ktpHilang: 10, perubahanData: 19, gantiFoto: 4, gantiTandaTangan: 2, ktpRusak: 2, cetakLuarDomisili: 7,
  }),
  makeRecord('sr-22', '2026-12-08', 'Dewi Lestari', 'dewi.opt@mempawah.go.id', 'Kantor Disdukcapil Mempawah', {
    perekamanBaru: 25, ktpHilang: 7, perubahanData: 14, gantiFoto: 4, gantiTandaTangan: 2, ktpRusak: 1, cetakLuarDomisili: 5,
  }),
];
