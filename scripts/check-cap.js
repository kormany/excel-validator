import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import XLSX from 'xlsx';

// Run against a locally started application. Only temporary, uniquely identified data is written.
const serviceUrl = 'http://localhost:4004/odata/v4/excel/';
const templateId = randomUUID();
const fieldId = randomUUID();
const uploadIds = [];
let created = false;

async function request(path, method = 'GET', data, expectedStatus) {
    const response = await fetch(serviceUrl + path, {
        method,
        ...(data === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
    });
    const body = await response.text();
    if (expectedStatus === undefined) assert.ok(response.ok, `${method} ${path}: ${response.status} ${body.slice(0, 300)}`);
    else assert.equal(response.status, expectedStatus, `${method} ${path}: ${body.slice(0, 300)}`);
    return body ? JSON.parse(body) : null;
}

function spreadsheet(matrix) {
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(matrix), 'Data');
    return XLSX.write(book, { type: 'base64', bookType: 'xlsx' });
}

const template = {
    ID: templateId, name: `API smoke test ${templateId}`,
    fields: [{ ID: fieldId, name: 'Amount', dataType: 'Number', required: true, position: 1 }]
};

try {
    await request('Templates', 'POST', template, 201);
    created = true;
    await request(`Templates(${templateId})`, 'PATCH', { fields: [{ ...template.fields[0], regex: '^\\d+$' }] });
    const stored = await request(`Templates(${templateId})?$expand=fields`);
    assert.equal(stored.fields[0].regex, '^\\d+$');
    await request(`Templates(${templateId})`, 'PATCH', { fields: [{ ...template.fields[0], regex: '[' }] }, 400);
    await request(`TemplateFields(${fieldId})`, 'PATCH', { regex: '[' }, 405);

    const upload = { template_ID: templateId, fileName: 'smoke-test.xlsx' };
    await request('Uploads', 'POST', { ...upload, content: Buffer.from('not Excel').toString('base64') }, 400);
    await request('Uploads', 'POST', { ...upload, content: spreadsheet([['Amount', ' amount '], [1, 2]]) }, 400);

    for (const [matrix, status] of [
        [[['Amount'], [12]], 'VALID'],
        [[['Extra'], ['unexpected']], 'HAS_ERRORS']
    ]) {
        const result = await request('Uploads', 'POST', { ...upload, content: spreadsheet(matrix) }, 201);
        assert.ok(result.ID, 'Upload response must contain the new ID.');
        uploadIds.push(result.ID);
        assert.equal(result.status, status);
        const saved = await request(`Uploads(${result.ID})?$select=rowsJson,status`);
        assert.equal(saved.status, status);
        assert.equal(JSON.parse(saved.rowsJson).length, 1);
        const filter = encodeURIComponent(`upload_ID eq ${result.ID}`);
        const errors = await request(`ValidationErrors?$filter=${filter}`);
        if (status === 'VALID') assert.deepEqual(errors.value, []);
        else assert.deepEqual(errors.value.map(error => error.errorType).sort(), ['MISSING_COLUMN', 'UNKNOWN_COLUMN']);
    }
    console.log('CAP smoke test passed.');
} finally {
    // Do not delete anything unless its identity was created by this run.
    if (created) {
        // Also remove any upload that committed before a failed response assertion.
        try {
            const filter = encodeURIComponent(`template_ID eq ${templateId}`);
            const uploads = await request(`Uploads?$filter=${filter}&$select=ID`);
            uploadIds.push(...uploads.value.map(upload => upload.ID));
        } catch (error) {
            console.error('Could not list temporary uploads:', error.message);
        }
        for (const id of new Set(uploadIds)) {
            try { await request(`Uploads(${id})`, 'DELETE'); }
            catch (error) { console.error(`Could not remove temporary upload ${id}:`, error.message); process.exitCode = 1; }
        }
        try { await request(`Templates(${templateId})`, 'DELETE'); }
        catch (error) { console.error(`Could not remove temporary template ${templateId}:`, error.message); process.exitCode = 1; }
    }
}
