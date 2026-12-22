import ExcelJS from 'exceljs';

export interface ExcelColumnSpec {
  header: string;
  key: string;
  type?: 'text' | 'number' | 'money' | 'datetime';
  width?: number;
}

export interface ExcelSheetSpec {
  name: string;
  columns: ExcelColumnSpec[];
  rows: Array<Record<string, unknown>>;
}

/**
 * 通用多 Sheet Excel 导出工具：
 * - money 列自动从整数分转换为 2 位小数元
 * - 自动按表头与内容长度估算列宽
 */
export async function exportExcelFile(
  filePath: string,
  options: { sheets: ExcelSheetSpec[] }
): Promise<void> {
  const wb = new ExcelJS.Workbook();

  for (const sheet of options.sheets) {
    const ws = wb.addWorksheet(sheet.name);
    ws.columns = sheet.columns.map((col) => ({
      header: col.header,
      key: col.key,
      width: col.width ?? Math.max(12, col.header.length * 2 + 4)
    }));
    ws.getRow(1).font = { bold: true };

    const maxLen = sheet.columns.map((c) => c.header.length * 2 + 2);

    for (const rawRow of sheet.rows) {
      const formatted: Record<string, unknown> = {};
      sheet.columns.forEach((col, idx) => {
        const val = rawRow[col.key];
        let out: unknown = val ?? '';
        if (col.type === 'money' && typeof val === 'number') {
          out = Number((val / 100).toFixed(2));
        }
        formatted[col.key] = out;

        const strLen = String(out).length + 4;
        if (strLen > maxLen[idx]) {
          maxLen[idx] = Math.min(42, strLen);
        }
      });
      ws.addRow(formatted);
    }

    sheet.columns.forEach((col, idx) => {
      if (!col.width) {
        ws.getColumn(idx + 1).width = Math.max(12, maxLen[idx]);
      }
      if (col.type === 'money') {
        ws.getColumn(idx + 1).numFmt = '0.00';
      }
    });
  }

  await wb.xlsx.writeFile(filePath);
}
