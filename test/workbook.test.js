import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import XLSX from 'xlsx';
import { readSpreadsheet } from '../srv/lib/excelParser.js';
import { processUpload } from '../srv/lib/uploadProcessor.js';
import { validateDataset } from '../srv/lib/datasetValidator.js';
import { limits } from '../srv/lib/validationLimits.js';

function workbook(matrix, secondSheet) {
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(matrix, { cellDates: true }), 'Data');
    if (secondSheet) XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(secondSheet), 'Ignored');
    return XLSX.write(book, { type: 'buffer', bookType: 'xlsx' });
}

const fields = [
    { name: 'Amount', dataType: 'Number', required: true },
    { name: 'Date', dataType: 'Date', required: true },
    { name: 'Active', dataType: 'Boolean' }
];

test('real workbook round-trip: typed cells, formatted numbers and first sheet only', async () => {
    const book = XLSX.utils.book_new();
    const sheet = XLSX.utils.aoa_to_sheet([['Amount', 'Date', 'Active'], [1234.5, new Date('2024-02-29T00:00:00Z'), false]], { cellDates: true });
    sheet.A2.z = '#,##0.00';
    XLSX.utils.book_append_sheet(book, sheet, 'Data');
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['Other'], ['ignored']]), 'Ignored');
    const buffer = XLSX.write(book, { type: 'buffer', bookType: 'xlsx' });
    const result = await processUpload(buffer.toString('base64'), fields);
    assert.deepEqual(result.errors, []);
    assert.equal(JSON.parse(result.rowsJson)[0].Amount, '1,234.50');
    assert.equal(JSON.parse(result.rowsJson).length, 1);
});

test('duplicate, blank and invalid headers and empty spreadsheets are rejected', () => {
    for (const matrix of [[['A', ' a '], [1, 2]], [['A', ''], [1, 2]], [['A'.repeat(101)], [1]], [['A']], []]) {
        assert.throws(() => { const { rows } = readSpreadsheet(workbook(matrix)); [...rows]; }, { status: 400 });
    }
    assert.throws(() => readSpreadsheet(Buffer.from('not an xlsx')), { status: 400 });
});

test('worksheet dimensions are bounded before iterating the rows', () => {
    const book = XLSX.utils.book_new();
    const sheet = XLSX.utils.aoa_to_sheet([['A'], [1]]);
    sheet['!ref'] = `A1:A${limits.rows + 2}`;
    XLSX.utils.book_append_sheet(book, sheet, 'Data');
    assert.throws(() => readSpreadsheet(XLSX.write(book, { type: 'buffer', bookType: 'xlsx' })), { status: 413 });
    const wide = [Array.from({ length: 101 }, (_, i) => `C${i}`), Array(101).fill(1)];
    assert.throws(() => readSpreadsheet(workbook(wide)), { status: 413 });
});

test('rows retain blank intermediate rows and column errors are not repeated', () => {
    const { headers, rows } = readSpreadsheet(workbook([['Amount', 'Extra'], [1, 'a'], [], [3, 'b']]));
    const result = validateDataset(rows, headers, fields);
    assert.equal(JSON.parse(result.rowsJson).length, 3);
    assert.equal(result.errors.filter(e => e.errorType === 'UNKNOWN_COLUMN').length, 1);
    assert.equal(result.errors.find(e => e.errorType === 'REQUIRED_FIELD').rowNumber, 2);
});

test('existing product sample remains valid and employee sample retains its regex error', async () => {
    const products = await processUpload(await readFile(new URL('../samples/products-valid.xlsx', import.meta.url)), [
        { name: 'ProductName', dataType: 'String', required: true }, { name: 'SKU', dataType: 'String', regex: '^[A-Z0-9-]+$', required: true },
        { name: 'Price', dataType: 'Number', required: true }, { name: 'Stock', dataType: 'Number' }
    ]);
    assert.deepEqual(products.errors, []);
    const employees = await processUpload(await readFile(new URL('../samples/employees-invalid.xlsx', import.meta.url)), [
        { name: 'Name', dataType: 'String', required: true }, { name: 'Email', dataType: 'String', regex: '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}$', required: true },
        { name: 'Age', dataType: 'Number' }, { name: 'HireDate', dataType: 'Date', required: true }
    ]);
    assert.ok(employees.errors.some(e => e.errorType === 'REGEX_MISMATCH' && e.columnName === 'Email'));
    assert.ok(!employees.errors.some(e => e.columnName === 'HireDate'));
});
