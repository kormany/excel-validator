import cds from '@sap/cds';
import { processUpload } from './lib/uploadProcessor.js';
import { validateTemplate } from './lib/templateValidator.js';
import { InputError } from './lib/InputError.js';
import { limits } from './lib/validationLimits.js';

const { SELECT, INSERT } = cds.ql;

export default cds.service.impl(function () {
    this.before(['CREATE', 'UPDATE'], 'Templates', validateTemplateRequest);
    this.before(['CREATE', 'UPDATE', 'DELETE'], 'TemplateFields', req =>
        req.reject(405, 'Modify template fields through their parent template.'));
    this.on('CREATE', 'Uploads', createUpload);
});

function validateTemplateRequest(req) {
    try {
        validateTemplate(req.data, req.event === 'CREATE');
    } catch (error) {
        if (error instanceof InputError) return req.reject(error.status, error.message);
        throw error;
    }
}

async function createUpload(req) {
    const tx = cds.transaction(req);
    const { template_ID, fileName, content } = req.data;
    if (typeof fileName !== 'string' || fileName.length > 255 || !fileName.toLowerCase().endsWith('.xlsx')) {
        return req.reject(400, 'Only .xlsx files with valid file names can be uploaded.');
    }
    if (!template_ID) return req.reject(400, 'No template selected.');
    if (!content) return req.reject(400, 'Uploaded file is empty.');

    const templateFields = await tx.run(
        SELECT.from('excel.validator.TemplateFields').where({ template_ID }).orderBy('position')
    );
    if (!templateFields.length) return req.reject(400, 'Selected template does not exist or contains no fields.');

    let result;
    try {
        result = await processUpload(content, templateFields);
    } catch (error) {
        if (error instanceof InputError) return req.reject(error.status, error.message);
        throw error;
    }

    const upload = {
        ID: cds.utils.uuid(), template_ID, fileName, rowsJson: result.rowsJson,
        status: result.errors.length ? 'HAS_ERRORS' : 'VALID'
    };
    await tx.run(INSERT.into('excel.validator.Uploads').entries({ ...upload, content: result.buffer }));
    await saveErrors(tx, upload.ID, result.errors);
    // Do not echo the full dataset in the upload response.
    return { ID: upload.ID, template_ID, fileName, status: upload.status };
}

async function saveErrors(tx, uploadId, errors) {
    for (let start = 0; start < errors.length; start += limits.insertBatchSize) {
        const entries = errors.slice(start, start + limits.insertBatchSize).map(error => ({
            ID: cds.utils.uuid(), upload_ID: uploadId, ...error
        }));
        await tx.run(INSERT.into('excel.validator.ValidationErrors').entries(entries));
    }
}
