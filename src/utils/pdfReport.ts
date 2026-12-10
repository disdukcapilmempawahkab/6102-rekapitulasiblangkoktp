import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { DEFAULT_LOGO_PATH } from '../data/sampleData';
import { AppSettings, PRINT_STATUS_LIST } from '../types/ktp';
import {
  formatAngka,
  formatTanggalID,
  GlobalStockSnapshot,
  PeriodAnalytics,
} from './calculations';

interface PdfReportInput {
  settings: AppSettings;
  startDate: string;
  endDate: string;
  lokasiFilter: string;
  operatorFilterLabel: string;
  stock: GlobalStockSnapshot;
  analytics: PeriodAnalytics;
}

interface LoadedImageInfo {
  dataUrl: string;
  width: number;
  height: number;
}

function loadImageAsPngDataUrl(src: string): Promise<LoadedImageInfo | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || 300;
        canvas.height = img.naturalHeight || 300;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0);
        resolve({
          dataUrl: canvas.toDataURL('image/png'),
          width: canvas.width,
          height: canvas.height,
        });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export function formatJabatanLines(jabatan: string): string[] {
  const trimmed = jabatan.trim();
  if (!trimmed) return [];

  if (trimmed.includes('\n')) {
    return trimmed
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
  }

  const fullMatch = trimmed.match(
    /^((?:Plt\.|Plh\.|Pj\.|Pjs\.)?\s*Kepala\s+Dinas)\s+(Kependudukan\s+dan\s+Pencatatan\s+Sipil)(?:\s+(Kab(?:upaten|\.)\s+Mempawah))?$/i
  );
  if (fullMatch) {
    const lines = [fullMatch[1].trim(), fullMatch[2].trim()];
    if (fullMatch[3]) {
      lines.push(fullMatch[3].trim());
    }
    return lines;
  }

  return [trimmed];
}

export async function downloadRekapPdf({
  settings,
  startDate,
  endDate,
  lokasiFilter,
  operatorFilterLabel,
  stock,
  analytics,
}: PdfReportInput): Promise<void> {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 14;

  // Muat logo (custom upload atau logo resmi Kab. Mempawah bawaan)
  const logoSrc = settings.logoDataUrl || DEFAULT_LOGO_PATH;
  const loadedLogo = await loadImageAsPngDataUrl(logoSrc);

  // Siapkan teks KOP Surat & hitung lebar aktual agar logo menempel rapi dekat teks
  const kopLine1 = (settings.kopPemerintah || 'PEMERINTAH KABUPATEN MEMPAWAH').toUpperCase();
  const kopLine2 = (
    settings.namaInstansi || 'DINAS KEPENDUDUKAN DAN PENCATATAN SIPIL'
  ).toUpperCase();
  const kopLine3 =
    settings.alamatInstansi || 'Jalan Raden Kusno Provinsi Kalimantan Barat';
  const kopLine4 = settings.kontakInstansi || '';

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(12);
  const w1 = doc.getTextWidth(kopLine1);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  const w2 = doc.getTextWidth(kopLine2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  const w3 = doc.getTextWidth(kopLine3);
  const w4 = kopLine4 ? doc.getTextWidth(kopLine4) : 0;

  const maxTextWidth = Math.max(w1, w2, w3, w4);

  let drawW = 0;
  let drawH = 0;
  const maxLogoH = 22;
  if (loadedLogo) {
    const maxLogoW = 24;
    const ratio = loadedLogo.width / Math.max(1, loadedLogo.height);
    drawW = maxLogoH * ratio;
    drawH = maxLogoH;
    if (drawW > maxLogoW) {
      drawW = maxLogoW;
      drawH = maxLogoW / ratio;
    }
  }

  const logoTextGap = loadedLogo ? 5.5 : 0;
  const maxAllowedGroupW = pageWidth - marginX * 2;
  const combinedWidth = Math.min(
    maxAllowedGroupW,
    drawW + logoTextGap + maxTextWidth
  );
  const groupLeftX = (pageWidth - combinedWidth) / 2;

  if (loadedLogo) {
    const logoX = Math.max(marginX, groupLeftX);
    const logoY = 8 + (maxLogoH - drawH) / 2;
    doc.addImage(loadedLogo.dataUrl, 'PNG', logoX, logoY, drawW, drawH);
  }

  // Pusatkan blok teks tepat di sebelah kanan logo (dekat & proporsional seperti contoh)
  const textBlockLeftX = groupLeftX + drawW + logoTextGap;
  const availableTextW = Math.max(80, pageWidth - marginX - textBlockLeftX);
  const effectiveTextW = Math.min(maxTextWidth, availableTextW);
  const textCenterX = loadedLogo
    ? textBlockLeftX + effectiveTextW / 2
    : pageWidth / 2;

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(12);
  doc.text(kopLine1, textCenterX, 12.5, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(kopLine2, textCenterX, 19, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(30, 41, 59);
  doc.text(kopLine3, textCenterX, 24.2, { align: 'center' });

  if (kopLine4) {
    doc.text(kopLine4, textCenterX, 28.8, {
      align: 'center',
    });
  }

  // Garis Kop Ganda (tebal di atas, tipis di bawah)
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.95);
  doc.line(marginX, 32.2, pageWidth - marginX, 32.2);
  doc.setLineWidth(0.3);
  doc.line(marginX, 33.4, pageWidth - marginX, 33.4);

  // Judul Laporan
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.text(
    'LAPORAN REKAPITULASI CETAK DAN PERSEDIAAN BLANGKO KTP-ELEKTRONIK',
    pageWidth / 2,
    40,
    { align: 'center' }
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  const periodeStr = `Periode Laporan: ${formatTanggalID(startDate)} s/d ${formatTanggalID(endDate)}   |   Lokasi: ${lokasiFilter === 'ALL' ? 'Semua Lokasi' : lokasiFilter}   |   Operator: ${operatorFilterLabel}`;
  doc.text(periodeStr, pageWidth / 2, 45.2, { align: 'center' });

  // Section 1: Ringkasan Stok Real-Time
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('1. Ringkasan Persediaan Blangko KTP-el (Real-Time Keseluruhan)', marginX, 51.8);

  autoTable(doc, {
    startY: 53.8,
    margin: { left: marginX, right: marginX },
    theme: 'grid',
    styles: {
      fontSize: 8.5,
      cellPadding: 2.5,
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center',
    },
    head: [
      [
        'Total Hibah Masuk',
        'Diambil Operator (Amprah)',
        'Sisa Ruang Penyimpanan',
        'Terpakai / Cetak (Semua)',
        'Sisa Laci Meja Operator',
        'Total Sisa Blangko Instansi',
      ],
    ],
    body: [
      [
        `${formatAngka(stock.totalHibahMasuk)} keping`,
        `${formatAngka(stock.totalDiambilOperator)} keping`,
        `${formatAngka(stock.sisaRuangKhusus)} keping`,
        `${formatAngka(stock.totalDicetakAllTime)} keping`,
        `${formatAngka(stock.totalSisaDiMejaSemua)} keping`,
        `${formatAngka(stock.totalSisaInstansi)} keping`,
      ],
    ],
    columnStyles: {
      0: { halign: 'right', fontStyle: 'bold' },
      1: { halign: 'right' },
      2: { halign: 'right', fontStyle: 'bold', textColor: [29, 78, 216] },
      3: { halign: 'right' },
      4: { halign: 'right', fontStyle: 'bold' },
      5: { halign: 'right', fontStyle: 'bold', textColor: [21, 128, 61] },
    },
  });

  // Section 2: Rekapitulasi Per Operator, Kategori & Status Cetak pada Periode
  const afterStockY =
    (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 7;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(
    `2. Rekapitulasi Cetak Per Operator, Kategori & Status (${formatTanggalID(startDate)} – ${formatTanggalID(endDate)})`,
    marginX,
    afterStockY
  );

  const isStatusMatched =
    analytics.periodTotal === analytics.periodStatusTotal &&
    analytics.mismatchRecords.length === 0;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  doc.text(
    `Ringkasan Status Cetak: Berhasil ${formatAngka(analytics.periodBerhasil)} keping  |  Gagal ${formatAngka(analytics.periodGagal)} keping  |  Total Status: ${formatAngka(analytics.periodStatusTotal)} vs Total 7 Kategori: ${formatAngka(analytics.periodTotal)} (${isStatusMatched ? 'Sesuai' : 'Ada Selisih'})`,
    marginX,
    afterStockY + 4.5
  );
  doc.setTextColor(15, 23, 42);

  const opHeaders = [
    'No',
    'Operator Cetak',
    'Lokasi Pelayanan Utama',
    ...PRINT_STATUS_LIST.map((s) => s.shortLabel),
    'Berhasil',
    'Gagal',
    'Total',
    '%',
  ];

  const opRows = analytics.operatorSummary.map((op, idx) => [
    String(idx + 1),
    op.operatorNama,
    op.lokasiUtama,
    ...PRINT_STATUS_LIST.map((s) => formatAngka(op.counts[s.key])),
    formatAngka(op.totalBerhasil),
    formatAngka(op.totalGagal),
    formatAngka(op.totalCetak),
    `${op.persentase.toFixed(1)}%`,
  ]);

  if (opRows.length === 0) {
    opRows.push([
      '-',
      'Tidak ada data laporan cetak pada periode ini',
      '-',
      ...PRINT_STATUS_LIST.map(() => '0'),
      '0',
      '0',
      '0',
      '0%',
    ]);
  }

  const totalFoot = [
    '',
    'TOTAL KESELURUHAN PERIODE',
    `${analytics.filteredRecords.length} laporan`,
    ...PRINT_STATUS_LIST.map((s) => formatAngka(analytics.periodCounts[s.key])),
    formatAngka(analytics.periodBerhasil),
    formatAngka(analytics.periodGagal),
    formatAngka(analytics.periodTotal),
    analytics.periodTotal > 0 ? '100%' : '0%',
  ];

  autoTable(doc, {
    startY: afterStockY + 6.5,
    margin: { left: marginX, right: marginX },
    theme: 'grid',
    styles: {
      fontSize: 7.4,
      cellPadding: 1.9,
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
    },
    headStyles: {
      fillColor: [30, 41, 59],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    footStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
    },
    head: [opHeaders],
    body: opRows,
    foot: [totalFoot],
    columnStyles: {
      0: { halign: 'center', cellWidth: 8 },
      1: { cellWidth: 30, fontStyle: 'bold' },
      2: { cellWidth: 34 },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right' },
      7: { halign: 'right' },
      8: { halign: 'right' },
      9: { halign: 'right' },
      10: { halign: 'right', textColor: [21, 128, 61], fontStyle: 'bold' },
      11: { halign: 'right', textColor: [185, 28, 28], fontStyle: 'bold' },
      12: { halign: 'right', fontStyle: 'bold' },
      13: { halign: 'right' },
    },
  });

  // Section 3: Sisa Laci Meja Per Operator
  let nextY =
    (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 7;
  if (nextY > 155) {
    doc.addPage();
    nextY = 16;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('3. Monitoring Sisa Blangko di Laci Meja Per Operator', marginX, nextY);

  const deskRows = stock.operatorDeskStocks.map((d, idx) => [
    String(idx + 1),
    d.operatorNama,
    formatAngka(d.totalDiambil),
    formatAngka(d.totalDicetakAllTime),
    formatAngka(d.sisaDiMeja),
    d.terakhirAmprahTanggal ? formatTanggalID(d.terakhirAmprahTanggal) : '-',
    d.statusStok === 'aman'
      ? 'Aman'
      : d.statusStok === 'rendah'
      ? 'Segera Amprah'
      : d.statusStok === 'belum_amprah'
      ? 'Belum Catat Amprah'
      : 'Habis / Cek Input',
  ]);

  if (deskRows.length === 0) {
    deskRows.push(['-', 'Belum ada catatan pengambilan maupun cetak', '0', '0', '0', '-', '-']);
  }

  autoTable(doc, {
    startY: nextY + 2,
    margin: { left: marginX, right: marginX },
    theme: 'grid',
    styles: {
      fontSize: 8,
      cellPadding: 2.2,
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
    },
    headStyles: {
      fillColor: [30, 41, 59],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    head: [
      [
        'No',
        'Nama Operator',
        'Total Amprah (Keping)',
        'Total Terpakai (Semua)',
        'Sisa di Laci Meja',
        'Amprah Terakhir',
        'Status Meja',
      ],
    ],
    body: deskRows,
    columnStyles: {
      0: { halign: 'center', cellWidth: 10 },
      1: { fontStyle: 'bold' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right', fontStyle: 'bold' },
      5: { halign: 'center' },
      6: { halign: 'center' },
    },
  });

  if (analytics.monthlyOperatorSummary.length > 0) {
    let monthY =
      (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 7;
    if (monthY > 155) {
      doc.addPage();
      monthY = 16;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text('4. Rekapitulasi Per Bulan Per Nama Operator', marginX, monthY);

    autoTable(doc, {
      startY: monthY + 2,
      margin: { left: marginX, right: marginX },
      theme: 'grid',
      styles: {
        fontSize: 7.4,
        cellPadding: 1.9,
        textColor: [15, 23, 42],
        lineColor: [203, 213, 225],
      },
      headStyles: {
        fillColor: [30, 41, 59],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      head: [
        [
          'Bulan',
          'Operator Cetak',
          'Lap.',
          ...PRINT_STATUS_LIST.map((s) => s.shortLabel),
          'Berhasil',
          'Gagal',
          'Total Cetak',
        ],
      ],
      body: analytics.monthlyOperatorSummary.map((m) => [
        m.monthLabel,
        m.operatorNama,
        String(m.jumlahLaporan),
        ...PRINT_STATUS_LIST.map((s) => formatAngka(m.counts[s.key])),
        formatAngka(m.totalBerhasil),
        formatAngka(m.totalGagal),
        formatAngka(m.totalCetak),
      ]),
      columnStyles: {
        0: { fontStyle: 'bold' },
        1: { fontStyle: 'bold' },
        2: { halign: 'center' },
        3: { halign: 'right' },
        4: { halign: 'right' },
        5: { halign: 'right' },
        6: { halign: 'right' },
        7: { halign: 'right' },
        8: { halign: 'right' },
        9: { halign: 'right' },
        10: { halign: 'right', textColor: [21, 128, 61], fontStyle: 'bold' },
        11: { halign: 'right', textColor: [185, 28, 28], fontStyle: 'bold' },
        12: { halign: 'right', fontStyle: 'bold' },
      },
    });
  }

  // Signature Block (rata tengah semua dari tulisan "Mengetahui," / "Mempawah, ...")
  let sigY =
    (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
  if (sigY > 152) {
    doc.addPage();
    sigY = 20;
  }

  const today = new Date();
  const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

  interface SignerRenderOptions {
    centerX: number;
    topLabel: string;
    jabatan: string;
    nama: string;
    pangkat: string;
    nip: string;
    maxWidth: number;
  }

  const renderSignerBlock = ({
    centerX,
    topLabel,
    jabatan,
    nama,
    pangkat,
    nip,
    maxWidth,
  }: SignerRenderOptions) => {
    let curY = sigY;
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(topLabel, centerX, curY, { align: 'center' });
    curY += 4.3;

    const cleanJabatan = jabatan.trim();
    if (cleanJabatan) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      const baseLines = formatJabatanLines(cleanJabatan);
      baseLines.forEach((rawLine) => {
        const wrappedLines = doc.splitTextToSize(rawLine, maxWidth) as string[];
        wrappedLines.forEach((line) => {
          doc.text(line, centerX, curY, { align: 'center' });
          curY += 4;
        });
      });
    } else {
      curY += 4;
    }

    // Ruang tanda tangan
    curY += 15;

    const cleanNama = nama.trim();
    if (cleanNama) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.text(cleanNama, centerX, curY, { align: 'center' });
      const nameWidth = doc.getTextWidth(cleanNama);
      doc.setDrawColor(15, 23, 42);
      doc.setLineWidth(0.28);
      doc.line(
        centerX - nameWidth / 2,
        curY + 0.9,
        centerX + nameWidth / 2,
        curY + 0.9
      );
      curY += 4.2;
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);

    const cleanPangkat = pangkat.trim();
    if (cleanPangkat) {
      doc.text(cleanPangkat, centerX, curY, { align: 'center' });
      curY += 4;
    }

    const cleanNip = nip.trim();
    if (cleanNip) {
      doc.text(cleanNip, centerX, curY, { align: 'center' });
    }
  };

  const showPengelola = settings.tampilkanPengelolaDiPdf !== false;
  const hasLeftSigner =
    Boolean(settings.jabatanKepalaDinas?.trim()) ||
    Boolean(settings.namaKepalaDinas?.trim()) ||
    Boolean(settings.pangkatKepalaDinas?.trim()) ||
    Boolean(settings.nipKepalaDinas?.trim());

  const leftCenterX = 72;
  const rightCenterX = pageWidth - 72;

  if (showPengelola) {
    if (hasLeftSigner) {
      renderSignerBlock({
        centerX: leftCenterX,
        topLabel: 'Mengetahui,',
        jabatan: settings.jabatanKepalaDinas || '',
        nama: settings.namaKepalaDinas || '',
        pangkat: settings.pangkatKepalaDinas || '',
        nip: settings.nipKepalaDinas || '',
        maxWidth: 108,
      });
    }

    renderSignerBlock({
      centerX: rightCenterX,
      topLabel: `Mempawah, ${formatTanggalID(todayIso)}`,
      jabatan: settings.jabatanPengelolaBlangko || '',
      nama: settings.namaPengelolaBlangko || '',
      pangkat: settings.pangkatPengelolaBlangko || '',
      nip: settings.nipPengelolaBlangko || '',
      maxWidth: 104,
    });
  } else if (hasLeftSigner) {
    renderSignerBlock({
      centerX: rightCenterX,
      topLabel: `Mempawah, ${formatTanggalID(todayIso)}`,
      jabatan: settings.jabatanKepalaDinas || '',
      nama: settings.namaKepalaDinas || '',
      pangkat: settings.pangkatKepalaDinas || '',
      nip: settings.nipKepalaDinas || '',
      maxWidth: 108,
    });
  } else {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(`Mempawah, ${formatTanggalID(todayIso)}`, rightCenterX, sigY, {
      align: 'center',
    });
  }

  const safeFile = `Laporan_Blangko_KTPel_Mempawah_${startDate}_sd_${endDate}.pdf`;
  doc.save(safeFile);
}
