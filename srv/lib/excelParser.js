import XLSX from 'xlsx';
import { InputError } from './InputError.js';
import { limits } from './validationLimits.js';
import { headerKey } from './templateValidator.js';

export function readSpreadsheet(buffer) {
    let workbook;
    try {
        workbook = XLSX.read(buffer, {
            type: 'buffer', sheets: 0, cellDates: true, sheetRows: limits.rows + 2, WTF: true
        });
    } catch {
        throw new InputError('The workbook is damaged or could not be read.');
    }
    if (workbook.bookType !== 'xlsx') throw new InputError('Only XLSX workbooks are supported.');
    const sheet = workbook.Sheets?.[workbook.SheetNames?.[0]];
    if (!sheet?.['!ref']) throw new InputError('The first worksheet is empty.');
    const range = XLSX.utils.decode_range(sheet['!fullref'] || sheet['!ref']);
    const rowCount = range.e.r - range.s.r;
    const columnCount = range.e.c - range.s.c + 1;
    if (rowCount < 1 || columnCount < 1) throw new InputError('The worksheet must contain headers and data rows.');
    if (rowCount > limits.rows || columnCount > limits.columns || rowCount * columnCount > limits.cells) {
        throw new InputError(`Worksheet exceeds the limit of ${limits.rows} rows, ${limits.columns} columns or ${limits.cells} data cells.`, 413);
    }
    // sheetRows can truncate workbooks with a leading offset. Never accept silently truncated data.
    if (range.e.r > XLSX.utils.decode_range(sheet['!ref']).e.r) {
        throw new InputError('The worksheet exceeds the supported row range.', 413);
    }
    const columns = Array.from({ length: columnCount }, (_, index) => XLSX.utils.encode_col(range.s.c + index));
    const headers = readHeaders(sheet, columns, range.s.r + 1);

    return { headers, rows: readRows(sheet, columns, range.s.r + 2, range.e.r + 1) };
}

function readHeaders(sheet, columns, rowNumber) {
    const seen = new Set();
    return columns.map(column => {
        const cell = sheet[column + rowNumber];
        const name = cell ? String(XLSX.utils.format_cell(cell)).trim() : '';
        if (!name || name.length > 100 || cell?.t === 'e') {
            throw new InputError('Each worksheet column must have a valid header of 1–100 characters.');
        }
        const key = headerKey(name);
        if (seen.has(key)) throw new InputError(`Duplicate column header '${name}'.`);
        seen.add(key);
        return name;
    });
}

function* readRows(sheet, columns, firstRow, lastRow) {
    let characters = 0;
    let hasData = false;
    for (let rowNumber = firstRow; rowNumber <= lastRow; rowNumber++) {
        const row = columns.map(column => {
            const cell = sheet[column + rowNumber];
            const text = cell ? String(XLSX.utils.format_cell(cell)) : '';
            if (text.length > limits.cellCharacters) throw new InputError('A cell exceeds the supported text length.', 413);
            characters += text.length;
            if (characters > limits.textCharacters) throw new InputError('The worksheet contains too much text.', 413);
            if (text.trim() || (cell?.v != null && typeof cell.v !== 'string')) hasData = true;
            return { text, value: cell?.v, type: cell?.t };
        });
        yield row;
    }
    if (!hasData) throw new InputError('The worksheet contains no data values.');
}
