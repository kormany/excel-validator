import cds from '@sap/cds';
import { readSpreadsheet } from './lib/excelParser.js';
import { validateDataset } from './lib/datasetValidator.js';

const { SELECT, INSERT } = cds.ql;

export default cds.service.impl(function () {
    this.on('CREATE', 'Uploads', createUpload);
});

async function createUpload(req) {
    const tx = cds.transaction(req);

    try {
        const { template_ID, fileName, content } = req.data;

        if (!fileName || !fileName.toLowerCase().endsWith('.xlsx')) {
            return req.reject(400, 'Only .xlsx files can be uploaded.');
        }

        if (!template_ID) {
            return req.reject(400, 'No template selected.');
        }

        if (!content) {
            return req.reject(400, 'Uploaded file is empty.');
        }

        const templateFields = await tx.run(
            SELECT.from('excel.validator.TemplateFields')
                .where({ template_ID })
                .orderBy('position')
        );

        if (templateFields.length === 0) {
            return req.reject(400, 'Selected template contains no fields.');
        }

        const { buffer, headers, rows } = await readSpreadsheet(content);
        const validationErrors = validateDataset(rows, headers, templateFields);

        const upload = {
            ID: cds.utils.uuid(),
            template_ID,
            fileName,
            rowsJson: JSON.stringify(rows),
            status: validationErrors.length > 0 ? 'HAS_ERRORS' : 'VALID'
        };

        await tx.run(
            INSERT.into('excel.validator.Uploads').entries({
                ...upload,
                content: buffer
            })
        );

        if (validationErrors.length > 0) {
            const errorEntries = validationErrors.map(error => ({
                ID: cds.utils.uuid(),
                upload_ID: upload.ID,
                ...error
            }));

            await tx.run(
                INSERT.into('excel.validator.ValidationErrors').entries(errorEntries)
            );
        }

        return upload;
    } catch (error) {
        console.error('Excel processing error:', error);
        return req.reject(500, `Error processing file: ${error.message}`);
    }
}
