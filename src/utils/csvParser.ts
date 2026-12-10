import {
  PRINT_STATUS_LIST,
  PrintRecord,
  PrintStatusKey,
  StatusCounts,
} from '../types/ktp';

export function emptyStatusCounts(): StatusCounts {
  return {
    perekamanBaru: 0,
    ktpHilang: 0,
    perubahanData: 0,
    gantiFoto: 0,
    gantiTandaTangan: 0,
    ktpRusak: 0,
    cetakLuarDomisili: 0,
  };
}

export function sumStatusCounts(counts: StatusCounts): number {
  return (
    counts.perekamanBaru +
    counts.ktpHilang +
    counts.perubahanData +
    counts.gantiFoto +
    counts.gantiTandaTangan +
    counts.ktpRusak +
    counts.cetakLuarDomisili
  );
}

export function normalizePrintRecord(raw: Partial<PrintRecord>): PrintRecord {
  const counts: StatusCounts = {
    ...emptyStatusCounts(),
    ...(raw.counts || {}),
  };
  const kategoriSum = sumStatusCounts(counts);
  const hasOutcomeFields =
    typeof raw.berhasil === 'number' || typeof raw.gagal === 'number';
  const berhasil = hasOutcomeFields
    ? Math.max(0, Number(raw.berhasil) || 0)
    : kategoriSum;
  const gagal = hasOutcomeFields ? Math.max(0, Number(raw.gagal) || 0) : 0;
  const totalCetak = kategoriSum > 0 ? kategoriSum : berhasil + gagal;

  return {
    id:
      raw.id ||
      `rec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: raw.timestamp || '',
    email: raw.email || '',
    tanggalCetak: raw.tanggalCetak || '',
    lokasiPelayanan: raw.lokasiPelayanan || 'Kantor Disdukcapil Mempawah',
    operatorNama: raw.operatorNama || '',
    counts,
    berhasil,
    gagal,
    totalCetak,
  };
}

/**
 * Converts a standard Google Sheets edit/view URL into a public CSV export URL.
 * Also preserves already-published CSV URLs.
 */
export function resolveGoogleSheetCsvUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';

  // Already a gviz CSV or pub CSV or export CSV url
  if (
    trimmed.includes('output=csv') ||
    trimmed.includes('format=csv') ||
    trimmed.includes('tqx=out:csv')
  ) {
    return trimmed;
  }

  // Published web link without output=csv
  if (trimmed.includes('/pubhtml')) {
    return trimmed.replace('/pubhtml', '/pub?output=csv');
  }
  if (trimmed.includes('/pub') && !trimmed.includes('output=')) {
    return trimmed + (trimmed.includes('?') ? '&output=csv' : '?output=csv');
  }

  // Standard Google Sheets link: https://docs.google.com/spreadsheets/d/ID/edit#gid=123
  const sheetIdMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (sheetIdMatch) {
    const sheetId = sheetIdMatch[1];
    const gidMatch = trimmed.match(/[?&#]gid=(\d+)/);
    const gidParam = gidMatch ? `&gid=${gidMatch[1]}` : '';
    return `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv${gidParam}`;
  }

  return trimmed;
}

/**
 * Parses CSV or TSV text (auto-detecting delimiter) handling quoted cells cleanly.
 */
export function parseDelimitedRows(text: string): string[][] {
  const cleaned = text.replace(/^\uFEFF/, '').trim();
  if (!cleaned) return [];

  // Detect delimiter from first line (tab vs comma vs semicolon)
  const firstLineEnd = cleaned.indexOf('\n');
  const firstLine = firstLineEnd === -1 ? cleaned : cleaned.slice(0, firstLineEnd);
  const tabCount = (firstLine.match(/\t/g) || []).length;
  const commaCount = (firstLine.match(/,/g) || []).length;
  const semiCount = (firstLine.match(/;/g) || []).length;

  let delimiter = ',';
  if (tabCount > commaCount && tabCount >= semiCount) {
    delimiter = '\t';
  } else if (semiCount > commaCount && tabCount === 0) {
    delimiter = ';';
  }

  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const char = cleaned[i];
    const nextChar = cleaned[i + 1];

    if (inQuotes) {
      if (char === '"' && nextChar === '"') {
        currentCell += '"';
        i++;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        currentCell += char;
      }
    } else {
      if (char === '"') {
        inQuotes = true;
      } else if (char === delimiter) {
        currentRow.push(currentCell.trim());
        currentCell = '';
      } else if (char === '\r' && nextChar === '\n') {
        currentRow.push(currentCell.trim());
        rows.push(currentRow);
        currentRow = [];
        currentCell = '';
        i++;
      } else if (char === '\n' || char === '\r') {
        currentRow.push(currentCell.trim());
        rows.push(currentRow);
        currentRow = [];
        currentCell = '';
      } else {
        currentCell += char;
      }
    }
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell.trim());
    rows.push(currentRow);
  }

  return rows.filter((r) => r.some((cell) => cell !== ''));
}

const MONTH_NAME_MAP: Record<string, string> = {
  jan: '01',
  januari: '01',
  january: '01',
  feb: '02',
  februari: '02',
  february: '02',
  mar: '03',
  maret: '03',
  march: '03',
  apr: '04',
  april: '04',
  mei: '05',
  may: '05',
  jun: '06',
  juni: '06',
  june: '06',
  jul: '07',
  juli: '07',
  july: '07',
  agu: '08',
  agustus: '08',
  aug: '08',
  august: '08',
  sep: '09',
  sept: '09',
  september: '09',
  okt: '10',
  oktober: '10',
  oct: '10',
  october: '10',
  nov: '11',
  november: '11',
  des: '12',
  desember: '12',
  dec: '12',
  december: '12',
};

/**
 * Normalizes various Indonesian / Google Forms date formats to YYYY-MM-DD.
 */
export function normalizeDateString(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;

  // Strip time portion if present (e.g. "08/12/2026 14:32:10" or "2026-12-08T10:00:00")
  const datePart = s.split(/[T\s]+/)[0];

  // ISO YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = datePart.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    const mm = m.padStart(2, '0');
    const dd = d.padStart(2, '0');
    if (Number(mm) >= 1 && Number(mm) <= 12 && Number(dd) >= 1 && Number(dd) <= 31) {
      return `${y}-${mm}-${dd}`;
    }
  }

  // DD/MM/YYYY or DD-MM-YYYY (Indonesian default; falls back if second part > 12 -> MM/DD/YYYY)
  const dmyMatch = datePart.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmyMatch) {
    const p1 = Number(dmyMatch[1]);
    const p2 = Number(dmyMatch[2]);
    const year = dmyMatch[3];
    let day = p1;
    let month = p2;
    if (p2 > 12 && p1 <= 12) {
      // Clearly MM/DD/YYYY
      month = p1;
      day = p2;
    }
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  // Named month: e.g., "08 Des 2026" or "8 Desember 2026"
  const textMatch = s.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/);
  if (textMatch) {
    const day = Number(textMatch[1]);
    const monthKey = textMatch[2].toLowerCase();
    const year = textMatch[3];
    const mm = MONTH_NAME_MAP[monthKey];
    if (mm && day >= 1 && day <= 31) {
      return `${year}-${mm}-${String(day).padStart(2, '0')}`;
    }
  }

  // Fallback native Date parse
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const d = String(parsed.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  return null;
}

function parseIntSafe(val: string | undefined): number {
  if (!val) return 0;
  const cleaned = val.replace(/[^\d-]/g, '');
  const n = parseInt(cleaned, 10);
  return Number.isNaN(n) || n < 0 ? 0 : n;
}

export interface ParseResult {
  records: PrintRecord[];
  skippedRows: number;
  detectedColumns: string[];
  warnings: string[];
}

export function parseGoogleFormSpreadsheet(rawText: string): ParseResult {
  const rows = parseDelimitedRows(rawText);
  if (rows.length < 2) {
    return {
      records: [],
      skippedRows: 0,
      detectedColumns: rows[0] || [],
      warnings: [
        rows.length === 0
          ? 'Data kosong. Pastikan file CSV atau salinan tabel berisi baris header dan data.'
          : 'Hanya ditemukan baris header tanpa data respons.',
      ],
    };
  }

  const headers = rows[0];
  const normalizedHeaders = headers.map((h) => h.toLowerCase().trim());

  const findCol = (aliases: string[]): number => {
    for (const alias of aliases) {
      const exactIdx = normalizedHeaders.findIndex((h) => h === alias);
      if (exactIdx !== -1) return exactIdx;
    }
    for (const alias of aliases) {
      const partialIdx = normalizedHeaders.findIndex((h) => h.includes(alias));
      if (partialIdx !== -1) return partialIdx;
    }
    return -1;
  };

  const timestampIdx = findCol(['timestamp', 'cap waktu', 'waktu kirim']);
  const emailIdx = findCol(['email address', 'alamat email', 'pengumpulan email', 'email']);
  const tanggalIdx = findCol(['tanggal cetak', 'tgl cetak', 'tanggal pelayanan', 'tanggal']);
  const lokasiIdx = findCol(['lokasi pelayanan', 'lokasi', 'tempat pelayanan', 'unit layanan']);
  const operatorIdx = findCol([
    'operator cetak',
    'nama opt',
    'nama operator',
    'operator',
    'petugas',
  ]);
  const berhasilIdx = findCol([
    'berhasil',
    'cetak berhasil',
    'status berhasil',
    'sukses',
  ]);
  const gagalIdx = findCol(['gagal', 'cetak gagal', 'status gagal']);

  const statusIndices: Record<PrintStatusKey, number> = {
    perekamanBaru: -1,
    ktpHilang: -1,
    perubahanData: -1,
    gantiFoto: -1,
    gantiTandaTangan: -1,
    ktpRusak: -1,
    cetakLuarDomisili: -1,
  };

  for (const meta of PRINT_STATUS_LIST) {
    statusIndices[meta.key] = findCol(meta.headerAliases);
  }

  const warnings: string[] = [];
  if (operatorIdx === -1) {
    warnings.push('Kolom "Operator Cetak" tidak terdeteksi otomatis.');
  }
  if (tanggalIdx === -1 && timestampIdx === -1) {
    warnings.push('Kolom "Tanggal Cetak" maupun "Timestamp" tidak ditemukan.');
  }
  const hasOutcomeColumns = berhasilIdx !== -1 || gagalIdx !== -1;
  if (!hasOutcomeColumns) {
    warnings.push(
      'Kolom "Berhasil" dan "Gagal" belum ditemukan di tabel; sementara dihitung sama dengan total kategori (dianggap Berhasil).'
    );
  }

  const records: PrintRecord[] = [];
  let skippedRows = 0;
  let mismatchCount = 0;

  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    if (row.every((c) => !c.trim())) continue;

    const timestamp = timestampIdx !== -1 ? row[timestampIdx] || '' : '';
    const email = emailIdx !== -1 ? row[emailIdx] || '' : '';
    const rawTanggal = tanggalIdx !== -1 ? row[tanggalIdx] || '' : '';
    const tanggalCetak =
      normalizeDateString(rawTanggal) || normalizeDateString(timestamp);

    const operatorRaw = operatorIdx !== -1 ? row[operatorIdx] || '' : '';
    const operatorNama = operatorRaw.trim().replace(/\s+/g, ' ');
    const lokasiPelayanan =
      (lokasiIdx !== -1 ? row[lokasiIdx] || '' : '').trim() ||
      'Kantor Disdukcapil Mempawah';

    if (!tanggalCetak || !operatorNama) {
      skippedRows++;
      continue;
    }

    const counts = emptyStatusCounts();
    for (const meta of PRINT_STATUS_LIST) {
      const idx = statusIndices[meta.key];
      if (idx !== -1) {
        counts[meta.key] = parseIntSafe(row[idx]);
      }
    }

    const kategoriSum = sumStatusCounts(counts);
    const berhasil = hasOutcomeColumns
      ? berhasilIdx !== -1
        ? parseIntSafe(row[berhasilIdx])
        : Math.max(0, kategoriSum - (gagalIdx !== -1 ? parseIntSafe(row[gagalIdx]) : 0))
      : kategoriSum;
    const gagal = hasOutcomeColumns
      ? gagalIdx !== -1
        ? parseIntSafe(row[gagalIdx])
        : Math.max(0, kategoriSum - berhasil)
      : 0;

    if (hasOutcomeColumns && kategoriSum !== berhasil + gagal) {
      mismatchCount++;
    }

    const totalCetak = kategoriSum > 0 ? kategoriSum : berhasil + gagal;

    const opSlug = operatorNama
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 36);

    records.push({
      id: `gf_${r}_${tanggalCetak}_${opSlug || 'opt'}`,
      timestamp: timestamp || `${tanggalCetak} 08:00:00`,
      email,
      tanggalCetak,
      lokasiPelayanan,
      operatorNama,
      counts,
      berhasil,
      gagal,
      totalCetak,
    });
  }

  if (mismatchCount > 0) {
    warnings.push(
      `Ditemukan ${mismatchCount} baris di spreadsheet yang total 7 kategorinya tidak sama dengan jumlah Berhasil + Gagal. Mohon cek kembali input Google Form.`
    );
  }

  return {
    records,
    skippedRows,
    detectedColumns: headers,
    warnings,
  };
}

export function generateGoogleFormCsvTemplate(): string {
  const headers = [
    'Timestamp',
    'Email Address',
    'Tanggal Cetak',
    'Lokasi Pelayanan',
    'Operator Cetak',
    'Perekaman Baru',
    'KTP Hilang',
    'Perubahan Data',
    'Ganti Foto',
    'Ganti Tanda Tangan',
    'KTP Rusak',
    'Luar Domisili',
    'Berhasil',
    'Gagal',
  ];
  const sampleRow = [
    '08/12/2026 15:30:00',
    'operator1.mempawah@gmail.com',
    '08/12/2026',
    'Kantor Disdukcapil Kab. Mempawah',
    'Rizky Pratama',
    '18',
    '4',
    '12',
    '3',
    '1',
    '2',
    '5',
    '43',
    '2',
  ];
  return `${headers.join(',')}\n${sampleRow.join(',')}\n`;
}
