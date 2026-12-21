import AdmZip from 'adm-zip';

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16)));
}

/**
 * 将 Excel 列字母（A, B, ..., Z, AA, ...）转为 0-based 列索引
 */
function colLettersToIndex(letters: string): number {
  let idx = 0;
  for (let i = 0; i < letters.length; i++) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  }
  return idx - 1;
}

/**
 * 解析 xl/sharedStrings.xml 中的共享字符串表
 */
function parseSharedStrings(xml: string): string[] {
  const result: string[] = [];
  const siRegex = /<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g;
  let siMatch: RegExpExecArray | null;
  while ((siMatch = siRegex.exec(xml)) !== null) {
    const body = siMatch[1];
    const tRegex = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
    let tMatch: RegExpExecArray | null;
    let combined = '';
    while ((tMatch = tRegex.exec(body)) !== null) {
      combined += decodeXmlEntities(tMatch[1]);
    }
    result.push(combined);
  }
  return result;
}

/**
 * 使用 adm-zip 直接解析标准 .xlsx 文件的第一个工作表为二维数组（兼容 Excel / WPS / ExcelJS）
 * 避免 exceljs@4.4 在 Electron/Node22 打包环境下的 readable-stream asyncIterator 兼容性 Bug
 */
export function readXlsxFirstSheetRows(filePath: string): Array<{ rowNumber: number; values: string[] }> {
  const zip = new AdmZip(filePath);

  // 读取共享字符串表（可选，部分精简 xlsx 不含此文件）
  const sharedEntry = zip.getEntry('xl/sharedStrings.xml');
  const sharedStrings = sharedEntry ? parseSharedStrings(sharedEntry.getData().toString('utf-8')) : [];

  // 查找第一个工作表（优先 xl/worksheets/sheet1.xml，否则匹配任意 xl/worksheets/sheet*.xml）
  let sheetEntry = zip.getEntry('xl/worksheets/sheet1.xml');
  if (!sheetEntry) {
    const entries = zip
      .getEntries()
      .filter((e) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(e.entryName))
      .sort((a, b) => a.entryName.localeCompare(b.entryName));
    sheetEntry = entries[0] ?? null;
  }

  if (!sheetEntry) {
    throw new Error('Excel 文件中未找到有效工作表（请确认文件为 .xlsx 格式）');
  }

  const sheetXml = sheetEntry.getData().toString('utf-8');
  const rows: Array<{ rowNumber: number; values: string[] }> = [];

  const rowRegex = /<row\b([^>]*)>([\s\S]*?)<\/row>/g;
  let rowMatch: RegExpExecArray | null;
  let fallbackRowNum = 0;

  while ((rowMatch = rowRegex.exec(sheetXml)) !== null) {
    fallbackRowNum += 1;
    const rowAttrs = rowMatch[1];
    const rowBody = rowMatch[2];
    const rAttr = /\br="(\d+)"/.exec(rowAttrs);
    const rowNumber = rAttr ? Number(rAttr[1]) : fallbackRowNum;

    const values: string[] = [];
    const cellRegex = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let cellMatch: RegExpExecArray | null;
    let fallbackColIdx = 0;

    while ((cellMatch = cellRegex.exec(rowBody)) !== null) {
      const attrs = cellMatch[1];
      const cellBody = cellMatch[2] ?? '';

      const refMatch = /\br="([A-Z]+)\d+"/i.exec(attrs);
      const colIdx = refMatch ? colLettersToIndex(refMatch[1].toUpperCase()) : fallbackColIdx;
      fallbackColIdx = colIdx + 1;

      const typeMatch = /\bt="([^"]+)"/.exec(attrs);
      const cellType = typeMatch ? typeMatch[1] : '';

      let cellValue = '';
      if (cellType === 'inlineStr') {
        const tRegex = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
        let tm: RegExpExecArray | null;
        while ((tm = tRegex.exec(cellBody)) !== null) {
          cellValue += decodeXmlEntities(tm[1]);
        }
      } else {
        const vMatch = /<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/.exec(cellBody);
        const rawVal = vMatch ? decodeXmlEntities(vMatch[1]) : '';
        if (cellType === 's') {
          const idx = Number(rawVal);
          cellValue = Number.isInteger(idx) && sharedStrings[idx] !== undefined ? sharedStrings[idx] : '';
        } else {
          cellValue = rawVal;
        }
      }

      while (values.length <= colIdx) {
        values.push('');
      }
      values[colIdx] = cellValue;
    }

    rows.push({ rowNumber, values });
  }

  return rows;
}
