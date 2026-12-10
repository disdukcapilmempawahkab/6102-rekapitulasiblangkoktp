import {
  AmprahRecord,
  DatePresetKey,
  GrantStockRecord,
  PRINT_STATUS_LIST,
  PrintRecord,
  PrintStatusKey,
  StatusCounts,
} from '../types/ktp';
import { emptyStatusCounts, sumStatusCounts } from './csvParser';

export function formatAngka(n: number): string {
  return new Intl.NumberFormat('id-ID').format(n);
}

const BULAN_PENDEK = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

const BULAN_PANJANG = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const HARI_PANJANG = [
  'Minggu',
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
];

export function parseLocalDate(yyyyMmDd: string): Date {
  const [y, m, d] = yyyyMmDd.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function toYyyyMmDd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatTanggalID(yyyyMmDd: string): string {
  if (!yyyyMmDd || !/^\d{4}-\d{2}-\d{2}$/.test(yyyyMmDd)) return yyyyMmDd || '-';
  const [y, m, d] = yyyyMmDd.split('-').map(Number);
  return `${String(d).padStart(2, '0')} ${BULAN_PENDEK[m - 1]} ${y}`;
}

export function formatTanggalPanjangID(yyyyMmDd: string): string {
  if (!yyyyMmDd || !/^\d{4}-\d{2}-\d{2}$/.test(yyyyMmDd)) return yyyyMmDd || '-';
  const dt = parseLocalDate(yyyyMmDd);
  const [y, m, d] = yyyyMmDd.split('-').map(Number);
  return `${HARI_PANJANG[dt.getDay()]}, ${d} ${BULAN_PANJANG[m - 1]} ${y}`;
}

export function formatBulanID(yyyyMm: string): string {
  if (!yyyyMm || !/^\d{4}-\d{2}$/.test(yyyyMm)) return yyyyMm;
  const [y, m] = yyyyMm.split('-').map(Number);
  return `${BULAN_PANJANG[m - 1]} ${y}`;
}

/**
 * Returns the Monday and Friday (Senin–Jumat) of the week containing yyyyMmDd.
 */
export function getMondayFridayOfDate(yyyyMmDd: string): {
  senin: string;
  jumat: string;
  minggu: string;
  label: string;
} {
  const dt = parseLocalDate(yyyyMmDd);
  const day = dt.getDay(); // 0=Sun, 1=Mon, ..., 6=Sat
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(dt);
  monday.setDate(dt.getDate() + diffToMonday);

  const friday = new Date(monday);
  friday.setDate(monday.getDate() + 4);

  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);

  const senin = toYyyyMmDd(monday);
  const jumat = toYyyyMmDd(friday);
  const minggu = toYyyyMmDd(sunday);

  return {
    senin,
    jumat,
    minggu,
    label: `${formatTanggalID(senin)} – ${formatTanggalID(jumat)}`,
  };
}

export function getPresetDateRange(
  preset: DatePresetKey,
  allRecords: PrintRecord[],
  todayRef?: string
): { startDate: string; endDate: string } {
  const refStr = todayRef || toYyyyMmDd(new Date());
  const refDate = parseLocalDate(refStr);

  if (preset === 'minggu-ini') {
    const { senin, jumat } = getMondayFridayOfDate(refStr);
    return { startDate: senin, endDate: jumat };
  }

  if (preset === 'minggu-lalu') {
    const lastWeek = new Date(refDate);
    lastWeek.setDate(refDate.getDate() - 7);
    const { senin, jumat } = getMondayFridayOfDate(toYyyyMmDd(lastWeek));
    return { startDate: senin, endDate: jumat };
  }

  if (preset === 'bulan-ini') {
    const start = new Date(refDate.getFullYear(), refDate.getMonth(), 1);
    const end = new Date(refDate.getFullYear(), refDate.getMonth() + 1, 0);
    return { startDate: toYyyyMmDd(start), endDate: toYyyyMmDd(end) };
  }

  // 'semua'
  if (allRecords.length === 0) {
    const { senin, jumat } = getMondayFridayOfDate(refStr);
    return { startDate: senin, endDate: jumat };
  }
  const sortedDates = allRecords.map((r) => r.tanggalCetak).sort();
  return {
    startDate: sortedDates[0],
    endDate: sortedDates[sortedDates.length - 1],
  };
}

export function normalizeOperatorKey(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

export interface OperatorDeskStock {
  operatorKey: string;
  operatorNama: string;
  lokasiTerakhir: string;
  totalDiambil: number;
  totalDicetakAllTime: number;
  sisaDiMeja: number;
  terakhirAmprahTanggal: string | null;
  terakhirAmprahJumlah: number;
  terakhirCetakTanggal: string | null;
  statusStok: 'aman' | 'rendah' | 'habis' | 'belum_amprah';
}

export interface GlobalStockSnapshot {
  totalHibahMasuk: number;
  totalDiambilOperator: number;
  sisaRuangKhusus: number;
  totalDicetakAllTime: number;
  totalSisaDiMejaSemua: number;
  totalSisaInstansi: number;
  operatorDeskStocks: OperatorDeskStock[];
}

export function computeGlobalStockSnapshot(
  grants: GrantStockRecord[],
  amprahList: AmprahRecord[],
  allPrintRecords: PrintRecord[],
  ambangBatasMeja: number
): GlobalStockSnapshot {
  const totalHibahMasuk = grants.reduce((sum, g) => sum + Math.max(0, g.jumlah), 0);
  const totalDiambilOperator = amprahList.reduce((sum, a) => sum + Math.max(0, a.jumlah), 0);
  const sisaRuangKhusus = totalHibahMasuk - totalDiambilOperator;
  const totalDicetakAllTime = allPrintRecords.reduce((sum, r) => sum + r.totalCetak, 0);
  const totalSisaDiMejaSemua = totalDiambilOperator - totalDicetakAllTime;
  const totalSisaInstansi = sisaRuangKhusus + totalSisaDiMejaSemua;

  const opMap = new Map<
    string,
    {
      displayName: string;
      lokasiTerakhir: string;
      totalDiambil: number;
      totalDicetakAllTime: number;
      terakhirAmprahTanggal: string | null;
      terakhirAmprahJumlah: number;
      terakhirCetakTanggal: string | null;
    }
  >();

  for (const amp of amprahList) {
    const key = normalizeOperatorKey(amp.operatorNama);
    if (!key) continue;
    const existing = opMap.get(key) || {
      displayName: amp.operatorNama.trim().replace(/\s+/g, ' '),
      lokasiTerakhir: 'Kantor Disdukcapil Mempawah',
      totalDiambil: 0,
      totalDicetakAllTime: 0,
      terakhirAmprahTanggal: null,
      terakhirAmprahJumlah: 0,
      terakhirCetakTanggal: null,
    };
    existing.totalDiambil += Math.max(0, amp.jumlah);
    if (!existing.terakhirAmprahTanggal || amp.tanggal >= existing.terakhirAmprahTanggal) {
      existing.terakhirAmprahTanggal = amp.tanggal;
      existing.terakhirAmprahJumlah = amp.jumlah;
    }
    opMap.set(key, existing);
  }

  for (const rec of allPrintRecords) {
    const key = normalizeOperatorKey(rec.operatorNama);
    if (!key) continue;
    const existing = opMap.get(key) || {
      displayName: rec.operatorNama.trim().replace(/\s+/g, ' '),
      lokasiTerakhir: rec.lokasiPelayanan,
      totalDiambil: 0,
      totalDicetakAllTime: 0,
      terakhirAmprahTanggal: null,
      terakhirAmprahJumlah: 0,
      terakhirCetakTanggal: null,
    };
    existing.totalDicetakAllTime += rec.totalCetak;
    if (!existing.terakhirCetakTanggal || rec.tanggalCetak >= existing.terakhirCetakTanggal) {
      existing.terakhirCetakTanggal = rec.tanggalCetak;
      if (rec.lokasiPelayanan) existing.lokasiTerakhir = rec.lokasiPelayanan;
    }
    opMap.set(key, existing);
  }

  const operatorDeskStocks: OperatorDeskStock[] = Array.from(opMap.entries())
    .map(([operatorKey, info]) => {
      const sisaDiMeja = info.totalDiambil - info.totalDicetakAllTime;
      let statusStok: OperatorDeskStock['statusStok'] = 'aman';
      if (info.totalDiambil === 0 && info.totalDicetakAllTime > 0) {
        statusStok = 'belum_amprah';
      } else if (sisaDiMeja <= 0) {
        statusStok = 'habis';
      } else if (sisaDiMeja <= ambangBatasMeja) {
        statusStok = 'rendah';
      }
      return {
        operatorKey,
        operatorNama: info.displayName,
        lokasiTerakhir: info.lokasiTerakhir,
        totalDiambil: info.totalDiambil,
        totalDicetakAllTime: info.totalDicetakAllTime,
        sisaDiMeja,
        terakhirAmprahTanggal: info.terakhirAmprahTanggal,
        terakhirAmprahJumlah: info.terakhirAmprahJumlah,
        terakhirCetakTanggal: info.terakhirCetakTanggal,
        statusStok,
      };
    })
    .sort((a, b) => a.sisaDiMeja - b.sisaDiMeja);

  return {
    totalHibahMasuk,
    totalDiambilOperator,
    sisaRuangKhusus,
    totalDicetakAllTime,
    totalSisaDiMejaSemua,
    totalSisaInstansi,
    operatorDeskStocks,
  };
}

export interface OperatorPeriodRow {
  operatorKey: string;
  operatorNama: string;
  lokasiUtama: string;
  jumlahLaporan: number;
  counts: StatusCounts;
  totalBerhasil: number;
  totalGagal: number;
  totalCetak: number;
  persentase: number;
}

export interface WeeklyPeriodRow {
  weekKey: string; // Senin YYYY-MM-DD
  senin: string;
  jumat: string;
  label: string;
  jumlahLaporan: number;
  counts: StatusCounts;
  totalBerhasil: number;
  totalGagal: number;
  totalCetak: number;
}

export interface MonthlyOperatorRow {
  monthKey: string; // YYYY-MM
  monthLabel: string;
  operatorKey: string;
  operatorNama: string;
  jumlahLaporan: number;
  counts: StatusCounts;
  totalBerhasil: number;
  totalGagal: number;
  totalCetak: number;
}

export interface DailySeriesPoint {
  tanggal: string;
  label: string;
  totalCetak: number;
  totalBerhasil: number;
  totalGagal: number;
  counts: StatusCounts;
}

export interface LocationPeriodRow {
  lokasi: string;
  jumlahLaporan: number;
  totalBerhasil: number;
  totalGagal: number;
  totalCetak: number;
  persentase: number;
}

export interface PeriodAnalytics {
  filteredRecords: PrintRecord[];
  periodCounts: StatusCounts;
  periodTotal: number;
  periodBerhasil: number;
  periodGagal: number;
  periodStatusTotal: number;
  mismatchRecords: PrintRecord[];
  operatorSummary: OperatorPeriodRow[];
  weeklySummary: WeeklyPeriodRow[];
  monthlyOperatorSummary: MonthlyOperatorRow[];
  monthlyTotals: Array<{
    monthKey: string;
    monthLabel: string;
    counts: StatusCounts;
    totalBerhasil: number;
    totalGagal: number;
    totalCetak: number;
  }>;
  dailySeries: DailySeriesPoint[];
  locationSummary: LocationPeriodRow[];
  uniqueOperatorsCount: number;
  uniqueLocationsCount: number;
}

function addCounts(target: StatusCounts, source: StatusCounts) {
  for (const meta of PRINT_STATUS_LIST) {
    const k: PrintStatusKey = meta.key;
    target[k] += source[k];
  }
}

export function computePeriodAnalytics(
  records: PrintRecord[],
  startDate: string,
  endDate: string,
  lokasiFilter: string,
  operatorFilter: string
): PeriodAnalytics {
  const filteredRecords = records
    .filter((r) => {
      if (startDate && r.tanggalCetak < startDate) return false;
      if (endDate && r.tanggalCetak > endDate) return false;
      if (lokasiFilter && lokasiFilter !== 'ALL' && r.lokasiPelayanan !== lokasiFilter) {
        return false;
      }
      if (
        operatorFilter &&
        operatorFilter !== 'ALL' &&
        normalizeOperatorKey(r.operatorNama) !== operatorFilter
      ) {
        return false;
      }
      return true;
    })
    .sort((a, b) => b.tanggalCetak.localeCompare(a.tanggalCetak));

  const periodCounts = emptyStatusCounts();
  let periodBerhasil = 0;
  let periodGagal = 0;
  const mismatchRecords: PrintRecord[] = [];

  const opMap = new Map<
    string,
    {
      operatorNama: string;
      lokasiCounts: Map<string, number>;
      jumlahLaporan: number;
      counts: StatusCounts;
      totalBerhasil: number;
      totalGagal: number;
      totalCetak: number;
    }
  >();
  const weekMap = new Map<string, WeeklyPeriodRow>();
  const monthOpMap = new Map<string, MonthlyOperatorRow>();
  const monthTotalMap = new Map<
    string,
    {
      monthKey: string;
      monthLabel: string;
      counts: StatusCounts;
      totalBerhasil: number;
      totalGagal: number;
      totalCetak: number;
    }
  >();
  const dayMap = new Map<string, DailySeriesPoint>();
  const locMap = new Map<
    string,
    { laporan: number; berhasil: number; gagal: number; total: number }
  >();

  for (const rec of filteredRecords) {
    const kategoriSum = sumStatusCounts(rec.counts);
    const berhasil =
      typeof rec.berhasil === 'number' ? rec.berhasil : kategoriSum;
    const gagal = typeof rec.gagal === 'number' ? rec.gagal : 0;

    addCounts(periodCounts, rec.counts);
    periodBerhasil += berhasil;
    periodGagal += gagal;

    if (kategoriSum !== berhasil + gagal) {
      mismatchRecords.push(rec);
    }

    // Operator breakdown
    const opKey = normalizeOperatorKey(rec.operatorNama);
    const opEntry = opMap.get(opKey) || {
      operatorNama: rec.operatorNama,
      lokasiCounts: new Map<string, number>(),
      jumlahLaporan: 0,
      counts: emptyStatusCounts(),
      totalBerhasil: 0,
      totalGagal: 0,
      totalCetak: 0,
    };
    opEntry.jumlahLaporan += 1;
    addCounts(opEntry.counts, rec.counts);
    opEntry.totalBerhasil += berhasil;
    opEntry.totalGagal += gagal;
    opEntry.totalCetak += rec.totalCetak;
    opEntry.lokasiCounts.set(
      rec.lokasiPelayanan,
      (opEntry.lokasiCounts.get(rec.lokasiPelayanan) || 0) + rec.totalCetak
    );
    opMap.set(opKey, opEntry);

    // Weekly Senin-Jumat breakdown
    const { senin, jumat, label } = getMondayFridayOfDate(rec.tanggalCetak);
    const weekEntry = weekMap.get(senin) || {
      weekKey: senin,
      senin,
      jumat,
      label,
      jumlahLaporan: 0,
      counts: emptyStatusCounts(),
      totalBerhasil: 0,
      totalGagal: 0,
      totalCetak: 0,
    };
    weekEntry.jumlahLaporan += 1;
    addCounts(weekEntry.counts, rec.counts);
    weekEntry.totalBerhasil += berhasil;
    weekEntry.totalGagal += gagal;
    weekEntry.totalCetak += rec.totalCetak;
    weekMap.set(senin, weekEntry);

    // Monthly per operator
    const monthKey = rec.tanggalCetak.slice(0, 7);
    const monthLabel = formatBulanID(monthKey);
    const moKey = `${monthKey}::${opKey}`;
    const moEntry = monthOpMap.get(moKey) || {
      monthKey,
      monthLabel,
      operatorKey: opKey,
      operatorNama: rec.operatorNama,
      jumlahLaporan: 0,
      counts: emptyStatusCounts(),
      totalBerhasil: 0,
      totalGagal: 0,
      totalCetak: 0,
    };
    moEntry.jumlahLaporan += 1;
    addCounts(moEntry.counts, rec.counts);
    moEntry.totalBerhasil += berhasil;
    moEntry.totalGagal += gagal;
    moEntry.totalCetak += rec.totalCetak;
    monthOpMap.set(moKey, moEntry);

    // Monthly totals
    const mtEntry = monthTotalMap.get(monthKey) || {
      monthKey,
      monthLabel,
      counts: emptyStatusCounts(),
      totalBerhasil: 0,
      totalGagal: 0,
      totalCetak: 0,
    };
    addCounts(mtEntry.counts, rec.counts);
    mtEntry.totalBerhasil += berhasil;
    mtEntry.totalGagal += gagal;
    mtEntry.totalCetak += rec.totalCetak;
    monthTotalMap.set(monthKey, mtEntry);

    // Daily series
    const dayEntry = dayMap.get(rec.tanggalCetak) || {
      tanggal: rec.tanggalCetak,
      label: formatTanggalID(rec.tanggalCetak).slice(0, 6),
      totalCetak: 0,
      totalBerhasil: 0,
      totalGagal: 0,
      counts: emptyStatusCounts(),
    };
    addCounts(dayEntry.counts, rec.counts);
    dayEntry.totalBerhasil += berhasil;
    dayEntry.totalGagal += gagal;
    dayEntry.totalCetak += rec.totalCetak;
    dayMap.set(rec.tanggalCetak, dayEntry);

    // Location
    const locEntry = locMap.get(rec.lokasiPelayanan) || {
      laporan: 0,
      berhasil: 0,
      gagal: 0,
      total: 0,
    };
    locEntry.laporan += 1;
    locEntry.berhasil += berhasil;
    locEntry.gagal += gagal;
    locEntry.total += rec.totalCetak;
    locMap.set(rec.lokasiPelayanan, locEntry);
  }

  const periodTotal = sumStatusCounts(periodCounts);
  const periodStatusTotal = periodBerhasil + periodGagal;

  const operatorSummary: OperatorPeriodRow[] = Array.from(opMap.entries())
    .map(([operatorKey, info]) => {
      let lokasiUtama = 'Kantor Disdukcapil Mempawah';
      let maxLoc = -1;
      for (const [loc, val] of info.lokasiCounts.entries()) {
        if (val > maxLoc) {
          maxLoc = val;
          lokasiUtama = loc;
        }
      }
      return {
        operatorKey,
        operatorNama: info.operatorNama,
        lokasiUtama,
        jumlahLaporan: info.jumlahLaporan,
        counts: info.counts,
        totalBerhasil: info.totalBerhasil,
        totalGagal: info.totalGagal,
        totalCetak: info.totalCetak,
        persentase: periodTotal > 0 ? (info.totalCetak / periodTotal) * 100 : 0,
      };
    })
    .sort((a, b) => b.totalCetak - a.totalCetak);

  const weeklySummary = Array.from(weekMap.values()).sort((a, b) =>
    a.senin.localeCompare(b.senin)
  );

  const monthlyOperatorSummary = Array.from(monthOpMap.values()).sort((a, b) => {
    const mCmp = b.monthKey.localeCompare(a.monthKey);
    if (mCmp !== 0) return mCmp;
    return b.totalCetak - a.totalCetak;
  });

  const monthlyTotals = Array.from(monthTotalMap.values()).sort((a, b) =>
    a.monthKey.localeCompare(b.monthKey)
  );

  const dailySeries = Array.from(dayMap.values()).sort((a, b) =>
    a.tanggal.localeCompare(b.tanggal)
  );

  const locationSummary: LocationPeriodRow[] = Array.from(locMap.entries())
    .map(([lokasi, info]) => ({
      lokasi,
      jumlahLaporan: info.laporan,
      totalBerhasil: info.berhasil,
      totalGagal: info.gagal,
      totalCetak: info.total,
      persentase: periodTotal > 0 ? (info.total / periodTotal) * 100 : 0,
    }))
    .sort((a, b) => b.totalCetak - a.totalCetak);

  return {
    filteredRecords,
    periodCounts,
    periodTotal,
    periodBerhasil,
    periodGagal,
    periodStatusTotal,
    mismatchRecords,
    operatorSummary,
    weeklySummary,
    monthlyOperatorSummary,
    monthlyTotals,
    dailySeries,
    locationSummary,
    uniqueOperatorsCount: operatorSummary.length,
    uniqueLocationsCount: locationSummary.length,
  };
}
