const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// Exercise UI5 modules without a browser or a running CAP service.
function loadModule(name, dependencies = {}, globals = {}) {
    let exported;
    const source = fs.readFileSync(path.join(__dirname, '../app/webapp', name + '.js'), 'utf8');
    vm.runInNewContext(source, {
        sap: { ui: { define: (names, factory) => {
            exported = factory(...names.map(name => dependencies[name]));
        } } },
        URL, console, ...globals
    }, { filename: name + '.js' });
    return exported;
}

const plain = value => JSON.parse(JSON.stringify(value));

class Model {
    constructor(data) { this.data = data; }
    setData(data) { this.data = data; }
    getData() { return this.data; }
    setSizeLimit(limit) { this.limit = limit; }
    setProperty(key, value) { this.data[key.slice(1)] = value; }
    getProperty(key) { return this.data[key.slice(1)]; }
}

class Control {
    constructor(options) { Object.assign(this, options); }
    setText(text) { this.text = text; }
    setTooltip(tooltip) { this.tooltip = tooltip; }
    addStyleClass(style) { this.style = style; }
}

class Table {
    destroyItems() { this.items = []; }
    destroyColumns() { this.columns = []; }
    addColumn(column) { this.columns.push(column); }
    addItem(item) { this.items.push(item); }
}

const Draft = loadModule('util/TemplateDraft');
const ValidationTable = loadModule('util/ValidationTable', {
    'sap/ui/model/json/JSONModel': Model,
    'sap/m/Label': Control, 'sap/m/Text': Control,
    'sap/m/Column': Control, 'sap/m/ColumnListItem': Control
});

test('editing does not mutate the selected template; payload normalizes fields', () => {
    const template = { ID: 'id', name: ' Sample ', fields: [
        { ID: 'field', name: ' Amount ', dataType: 'Number', required: true, regex: '' }
    ] };
    const draft = Draft.create(template);
    draft.fields[0].name = ' Total ';
    assert.equal(template.fields[0].name, ' Amount ');
    assert.equal(Draft.validate(draft), null);
    assert.deepEqual(plain(Draft.toPayload(draft)), {
        name: 'Sample', description: '', fields: [
            { ID: 'field', name: 'Total', dataType: 'Number', required: true, regex: null, position: 1 }
        ]
    });
});

test('draft rejects empty names, missing fields and case-insensitive duplicates', () => {
    const draft = Draft.create();
    assert.match(Draft.validate(draft), /Template name/);
    draft.name = 'Example';
    assert.match(Draft.validate(draft), /at least one/);
    draft.fields.push(Draft.createField());
    assert.match(Draft.validate(draft), /must have a name/);
    draft.fields[0].name = 'Value';
    draft.fields.push({ ...Draft.createField(), name: ' value ' });
    assert.match(Draft.validate(draft), /unique/);
});

test('800 rows are paged in batches of 50; errors stay on their original rows', () => {
    const table = new Table();
    const result = new ValidationTable(table);
    const rows = Array.from({ length: 800 }, (_, i) => ({ Name: `Row ${i + 1}`, Count: i }));
    result.show(rows, [
        { rowNumber: 51, columnName: 'Name', message: 'First error' },
        { rowNumber: 51, columnName: 'Name', message: 'Second error' },
        { rowNumber: 800, columnName: 'Count', message: 'Last error' }
    ]);
    assert.equal(table.items.length, 50);
    assert.equal(table.columns[0].header.style, 'validationError');
    assert.equal(result.model.data.hasPrevious, false);
    assert.equal(table.items[0].cells[0].style, undefined);
    result.nextPage();
    assert.equal(table.items[0].cells[0].text, 'Row 51');
    assert.equal(table.items[0].cells[0].tooltip, 'First error\nSecond error');
    assert.equal(table.items[0].cells[0].style, 'validationError');
    assert.equal(table.items[1].cells[0].style, undefined);
    for (let i = 0; i < 20; i++) result.nextPage();
    assert.equal(table.items.length, 50);
    assert.equal(table.items[49].cells[1].tooltip, 'Last error');
    assert.equal(result.model.data.hasNext, false);
    result.previousPage();
    assert.equal(table.items[0].cells[0].text, 'Row 701');
    result.clear();
    assert.equal(table.items.length, 0);
    assert.equal(table.columns.length, 0);
    assert.equal(result.model.data.visible, false);
});

test('partial last page, zero/false values and literal binding-like strings', () => {
    const table = new Table();
    const result = new ValidationTable(table);
    result.show(Array.from({ length: 51 }, () => ({ A: 0, B: false, C: '{literal}', D: null })), []);
    result.nextPage();
    assert.equal(table.items.length, 1);
    assert.deepEqual(Array.from(table.items[0].cells, cell => cell.text), ['0', 'false', '{literal}', '']);
    result.show([], []);
    assert.equal(table.items.length, 0);
    assert.equal(result.model.data.visible, false);
});

function mockApi(responses, calls) {
    return loadModule('service/ExcelApi', {}, {
        window: { location: { origin: 'http://localhost:4004' } },
        fetch: async (url, options) => {
            calls.push({ url, options });
            const response = responses.shift();
            assert.ok(response, 'unexpected request');
            return { ok: response.ok !== false, status: response.status || 200,
                text: async () => response.body === undefined ? '' : JSON.stringify(response.body) };
        }
    });
}

test('upload lists request metadata only and follow relative continuation links', async () => {
    const calls = [];
    const api = mockApi([
        { body: { value: [{ ID: 'one' }], '@odata.nextLink': 'Uploads?$skiptoken=1000' } },
        { body: { value: [{ ID: 'two' }] } }
    ], calls);
    assert.deepEqual(plain(await api.getUploads('template')), [{ ID: 'one' }, { ID: 'two' }]);
    const first = new URL(calls[0].url);
    assert.equal(first.searchParams.get('$select'), 'ID,fileName,status');
    assert.equal(first.searchParams.get('$filter'), 'template_ID eq template');
    assert.equal(calls[1].url, 'http://localhost:4004/odata/v4/excel/Uploads?$skiptoken=1000');
});

test('upload rows exclude binary content; writes tolerate empty responses', async () => {
    const calls = [];
    const api = mockApi([
        { body: { rowsJson: '[{"A":1}]' } }, { status: 204 }, { status: 204 }, { body: { ID: 'new' } }
    ], calls);
    assert.deepEqual(plain(await api.getUploadRows('id')), [{ A: 1 }]);
    assert.match(calls[0].url, /\?\$select=rowsJson$/);
    assert.equal(await api.deleteUpload('id'), null);
    await api.saveTemplate('id', { name: 'edited' });
    assert.equal(calls[2].options.method, 'PATCH');
    assert.deepEqual(JSON.parse(calls[2].options.body), { name: 'edited' });
    assert.equal((await api.uploadFile('id', 'test.xlsx', 'abc')).ID, 'new');
    assert.deepEqual(JSON.parse(calls[3].options.body), { template_ID: 'id', fileName: 'test.xlsx', content: 'abc' });
});

test('API errors are reported and cross-origin continuation links rejected', async () => {
    const calls = [];
    const api = mockApi([
        { ok: false, status: 500 },
        { body: { value: [], '@odata.nextLink': 'https://other.example/Uploads' } }
    ], calls);
    await assert.rejects(api.getTemplates(), /500/);
    await assert.rejects(api.getValidationErrors('id'), /continuation/);
    assert.equal(calls.length, 2);
});

test('controller preserves selected template and clears stale uploads when none remain', async () => {
    let templates = [{ ID: 'one', fields: [{ name: 'A' }] }, { ID: 'two', fields: [{ name: 'B' }] }];
    const requested = [];
    const controller = loadModule('controller/App.controller', {
        'sap/ui/core/mvc/Controller': { extend: (_, methods) => methods },
        '../service/ExcelApi': {
            getTemplates: async () => templates,
            getUploads: async id => { requested.push(id); return [{ ID: id + '-upload' }]; }
        }
    });
    controller._sizeLimit = 100;
    controller._model = new Model({ selectedId: 'two', templates: [], fields: [], uploads: [] });
    controller._resultTable = { clear() {} };
    await controller._loadTemplates();
    assert.equal(controller._model.data.selectedId, 'two');
    assert.equal(controller._model.data.fields[0].name, 'B');
    assert.equal(controller._model.data.uploads[0].ID, 'two-upload');
    templates = [templates[0]];
    await controller._loadTemplates();
    assert.equal(controller._model.data.selectedId, 'one');
    templates = [];
    await controller._loadTemplates();
    assert.equal(controller._model.data.selectedId, '');
    assert.equal(controller._model.data.fields.length, 0);
    assert.equal(controller._model.data.uploads.length, 0);
    assert.deepEqual(requested, ['two', 'one']);
});

test('header-only errors mark unexpected columns and display absent template headers', () => {
    const table = new Table();
    const result = new ValidationTable(table);
    result.show([{ A: 'valid', Extra: 'x' }, { A: 'valid', Extra: 'y' }], [
        { rowNumber: 0, columnName: 'Extra', message: 'Unexpected column' },
        { rowNumber: 0, columnName: 'Missing', message: 'Missing column' }
    ]);
    assert.equal(table.columns[1].header.tooltip, 'Unexpected column');
    assert.equal(table.columns[2].header.text, 'Missing');
    assert.equal(table.columns[2].header.tooltip, 'Missing column');
    assert.equal(table.items[1].cells[1].tooltip, 'Unexpected column');
    assert.equal(table.items[1].cells[2].text, '');
    assert.equal(table.items[1].cells[2].style, undefined);
});

test('invalid regex is rejected before saving the template', () => {
    const draft = Draft.create({ name: 'Example', fields: [{ name: 'A', dataType: 'String', regex: '[' }] });
    assert.match(Draft.validate(draft), /Invalid regular expression/);
});

test('server validation messages are exposed to the UI without exposing 500 details', async () => {
    const api = mockApi([{ ok: false, status: 400, body: { error: { message: 'Duplicate column' } } },
        { ok: false, status: 500, body: { error: { message: 'Internal details' } } }], []);
    await assert.rejects(api.getTemplates(), error => error.userMessage === 'Duplicate column');
    await assert.rejects(api.getTemplates(), error => error.userMessage === undefined && /500/.test(error.message));
});

test('missing columns with prototype names display empty cells', () => {
    const table = new Table();
    const result = new ValidationTable(table);
    result.show([{ A: 'valid' }], [{ rowNumber: 0, columnName: 'constructor', message: 'Missing column' }]);
    assert.equal(table.columns[1].header.text, 'constructor');
    assert.equal(table.items[0].cells[1].text, '');
});
