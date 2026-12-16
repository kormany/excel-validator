import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateDataset } from '../srv/lib/datasetValidator.js';
import { compileFields, validateTemplate } from '../srv/lib/templateValidator.js';
import { readUploadBuffer } from '../srv/lib/uploadBuffer.js';
import { runWorker } from '../srv/lib/uploadProcessor.js';
import { limits } from '../srv/lib/validationLimits.js';

const field = (name, dataType = 'String', options = {}) => ({ name, dataType, ...options });
const text = value => ({ type: 's', value, text: value });
const number = (value, formatted = String(value)) => ({ type: 'n', value, text: formatted });
const date = value => ({ type: 'd', value, text: '1/15/23' });
const bool = value => ({ type: 'b', value, text: String(value).toUpperCase() });
const empty = () => ({ text: '', value: undefined, type: undefined });
const codes = result => result.errors.map(error => error.errorType);

function checkCell(cell, dataType, options = {}) {
    return validateDataset([[cell]], ['Value'], [field('Value', dataType, options)]);
}

test('native Excel values retain their formatted display text and validate by raw type', () => {
    const result = validateDataset([[number(1200, '$1,200.00'), date(new Date('2023-01-15')), bool(false)]],
        ['Amount', 'Date', 'Active'], [field('Amount', 'Number'), field('Date', 'Date'), field('Active', 'Boolean')]);
    assert.deepEqual(result.errors, []);
    assert.deepEqual(JSON.parse(result.rowsJson), [{ Amount: '$1,200.00', Date: '1/15/23', Active: 'FALSE' }]);
});

test('numeric text accepts finite decimal values and rejects ambiguous or nonfinite values', () => {
    for (const value of ['0', '-12.5', '+.5', '2e3', ' 5 ']) {
        assert.deepEqual(codes(checkCell(text(value), 'Number')), [], value);
    }
    for (const value of ['Infinity', '1e999', 'NaN', '0x10', '1,000', 'true', '12abc']) {
        assert.deepEqual(codes(checkCell(text(value), 'Number')), ['TYPE_MISMATCH'], value);
    }
    assert.deepEqual(codes(checkCell(number(Infinity), 'Number')), ['TYPE_MISMATCH']);
    assert.deepEqual(codes(checkCell(number(0, ''), 'Number', { required: true })), []);
    assert.deepEqual(codes(checkCell(bool(true), 'Number')), ['TYPE_MISMATCH']);
});

test('dates validate actual dates and strict ISO calendar dates, including leap years', () => {
    for (const value of ['2024-02-29', '2000-02-29', '2023-12-31']) {
        assert.deepEqual(codes(checkCell(text(value), 'Date')), [], value);
    }
    for (const value of ['2023-02-29', '1900-02-29', '2024-04-31', '2024-13-01', '2024-2-3', '0000-01-01', 'tomorrow', '01/02/2024']) {
        assert.deepEqual(codes(checkCell(text(value), 'Date')), ['TYPE_MISMATCH'], value);
    }
    assert.deepEqual(codes(checkCell(date(new Date(NaN)), 'Date')), ['TYPE_MISMATCH']);
    assert.deepEqual(codes(checkCell(number(45000), 'Date')), ['TYPE_MISMATCH']);
});

test('Booleans accept Excel Booleans or case-insensitive true/false strings', () => {
    for (const cell of [bool(true), bool(false), text(' TRUE '), text('false')]) {
        assert.deepEqual(codes(checkCell(cell, 'Boolean')), []);
    }
    for (const cell of [text('yes'), text('0'), number(1), number(0)]) {
        assert.deepEqual(codes(checkCell(cell, 'Boolean')), ['TYPE_MISMATCH']);
    }
});

test('optional blanks skip other rules; required blanks get exactly one error', () => {
    for (const cell of [empty(), text('   ')]) {
        assert.deepEqual(codes(checkCell(cell, 'Number', { regex: '^9$' })), []);
        assert.deepEqual(codes(checkCell(cell, 'Number', { required: true, regex: '^9$' })), ['REQUIRED_FIELD']);
    }
});

test('regex applies to formatted trimmed text and can coexist with a type error', () => {
    assert.deepEqual(codes(checkCell(number(1234, '1,234'), 'Number', { regex: '^1,234$' })), []);
    assert.deepEqual(codes(checkCell(text('bad'), 'Number', { regex: '^9$' })), ['TYPE_MISMATCH', 'REGEX_MISMATCH']);
    assert.deepEqual(codes(checkCell(text('  ABC  '), 'String', { regex: '^ABC$' })), []);
});

test('headers match case-insensitively and missing/unknown columns are reported once', () => {
    const result = validateDataset([[text('A'), text('x')], [text('B'), text('y')]],
        ['name', 'Extra'], [field('Name'), field('Missing', 'String', { required: true })]);
    assert.deepEqual(result.errors.map(({ rowNumber, columnName, errorType }) => ({ rowNumber, columnName, errorType })), [
        { rowNumber: 0, columnName: 'Extra', errorType: 'UNKNOWN_COLUMN' },
        { rowNumber: 0, columnName: 'Missing', errorType: 'MISSING_COLUMN' }
    ]);
    assert.deepEqual(JSON.parse(result.rowsJson), [{ name: 'A', Extra: 'x' }, { name: 'B', Extra: 'y' }]);
});

test('errors refer to the displayed header and original data-row index', () => {
    const result = validateDataset([[number(1)], [text('bad')]], ['AMOUNT'], [field('Amount', 'Number')]);
    assert.equal(result.errors[0].columnName, 'AMOUNT');
    assert.equal(result.errors[0].rowNumber, 2);
});

test('Excel error cells are not mistaken for valid strings or blanks', () => {
    assert.deepEqual(codes(checkCell({ type: 'e', value: 7, text: '#DIV/0!' }, 'String')), ['CELL_ERROR']);
});

test('special column names survive JSON conversion without prototype mutation', () => {
    const result = validateDataset([[text('value'), text('other')]], ['__proto__', 'constructor'],
        [field('__proto__'), field('constructor')]);
    const row = JSON.parse(result.rowsJson)[0];
    assert.equal(Object.hasOwn(row, '__proto__'), true);
    assert.equal(row.__proto__, 'value');
    assert.equal(row.constructor, 'other');
});

test('invalid template rules are rejected before processing rows', () => {
    for (const fields of [[], [field(' ')], [field('X'), field(' x ')], [field('A', 'Unknown')],
        [field('X', 'String', { regex: '[' })], [field('X', 'String', { regex: 'a'.repeat(501) })],
        [field('X', 'String', { required: 'false' })], Array.from({ length: 101 }, (_, i) => field(`C${i}`))]) {
        assert.throws(() => compileFields(fields), { status: 400 });
    }
    assert.throws(() => validateDataset([], ['A'], [field('A', 'String', { regex: '[' })]), /Invalid regular expression/);
});

test('template creation and partial updates validate and normalize only supplied data', () => {
    const draft = { name: ' Example ', fields: [field(' Value ', 'Number', { position: 99 })] };
    validateTemplate(draft, true);
    assert.equal(draft.name, 'Example');
    assert.equal(draft.fields[0].name, 'Value');
    assert.equal(draft.fields[0].position, 1);
    assert.doesNotThrow(() => validateTemplate({ description: 'updated' }));
    assert.throws(() => validateTemplate({ name: ' ' }), /Template name/);
    assert.throws(() => validateTemplate({ name: 'X' }, true), /at least one/);
    assert.throws(() => validateTemplate({ fields: [] }), /at least one/);
});

test('10,000 rows and 200,000 cells can be processed using an iterator', () => {
    const fields = Array.from({ length: 20 }, (_, i) => field(`C${i}`, 'Number'));
    const row = fields.map(() => number(42));
    function* rows() { for (let i = 0; i < limits.rows; i++) yield row; }
    const result = validateDataset(rows(), fields.map(f => f.name), fields);
    assert.equal(result.errors.length, 0);
    const parsed = JSON.parse(result.rowsJson);
    assert.equal(parsed.length, limits.rows);
    assert.equal(parsed.at(-1).C19, '42');
});

test('error cap rejects rather than silently truncating results', () => {
    const fields = Array.from({ length: 100 }, (_, i) => field(`C${i}`, 'Number', { required: true }));
    const row = fields.map(() => empty());
    const atLimit = validateDataset(Array.from({ length: 200 }, () => row), fields.map(f => f.name), fields);
    assert.equal(atLimit.errors.length, limits.errors);
    assert.throws(() => validateDataset(Array.from({ length: 201 }, () => row), fields.map(f => f.name), fields), { status: 422 });
});

const zipPrefix = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x01]);

test('upload buffers accept binary, base64 and bounded streams', async () => {
    assert.deepEqual(await readUploadBuffer(zipPrefix), zipPrefix);
    assert.deepEqual(await readUploadBuffer(zipPrefix.toString('base64')), zipPrefix);
    async function* chunks() { yield zipPrefix.subarray(0, 2); yield zipPrefix.subarray(2); }
    assert.deepEqual(await readUploadBuffer(chunks()), zipPrefix);
});

test('invalid or oversized uploads are rejected before workbook parsing', async () => {
    for (const value of ['', Buffer.alloc(0), '!!!!', 'A===', 'AA=A', Buffer.from('fake spreadsheet'), null]) {
        await assert.rejects(readUploadBuffer(value), { status: 400 });
    }
    await assert.rejects(readUploadBuffer(Buffer.alloc(limits.fileBytes + 1)), { status: 413 });
    await assert.rejects(readUploadBuffer('A'.repeat(Math.ceil(limits.fileBytes / 3) * 4 + 4)), { status: 413 });
    async function* oversized() { yield Buffer.alloc(limits.fileBytes); yield Buffer.alloc(1); }
    await assert.rejects(readUploadBuffer(oversized()), { status: 413 });
});

function workerSource(source) { return new URL(`data:text/javascript,${encodeURIComponent(source)}`); }

test('worker forwards results and domain errors', async () => {
    const success = workerSource("import { parentPort, workerData } from 'node:worker_threads'; parentPort.postMessage({ result: workerData });");
    assert.deepEqual(await runWorker(success, { ok: true }, 2000), { ok: true });
    const failure = workerSource("import { parentPort } from 'node:worker_threads'; parentPort.postMessage({ error: { message: 'invalid', status: 400 } });");
    await assert.rejects(runWorker(failure, {}, 2000), { status: 400, message: 'invalid' });
});

test('worker timeout terminates CPU-bound processing without blocking the main thread', async () => {
    await assert.rejects(runWorker(workerSource('while (true) {}'), {}, 100), { status: 422 });
});

test('worker failures reject instead of leaving a pending request', async () => {
    await assert.rejects(runWorker(workerSource('throw new Error("unexpected failure")'), {}, 2000), /unexpected failure/);
    await assert.rejects(runWorker(workerSource(''), {}, 2000), /exited before returning a result/);
});
