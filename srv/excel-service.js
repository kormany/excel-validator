import cds from '@sap/cds';
import XLSX from 'xlsx';

async function convertToBuffer(content) {
    if (Buffer.isBuffer(content)) {
        return content;
    }

    if (typeof content === 'string') {
        return Buffer.from(content, 'base64');
    }

    if (content && typeof content[Symbol.asyncIterator] === 'function') {
        const chunks = [];
        for await (const chunk of content) {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        }
        return Buffer.concat(chunks);
    }

    throw new Error('Unsupported file format.');
}

export default cds.service.impl(async function () {

    this.on('CREATE', 'Uploads', async (req) => {
        const tx = cds.transaction(req);

        try {
            const { template_ID, fileName, content } = req.data;

            // Alapvető ellenőrzések
            if (!fileName || !fileName.toLowerCase().endsWith('.xlsx')) {
                return req.reject(400, "Only .xlsx files can be uploaded.");
            }

            if (!template_ID) {
                return req.reject(400, "No template selected.");
            }

            if (!content) {
                return req.reject(400, "Uploaded file is empty.");
            }

            // Kiválasztott template mezőinek lekérése
            const templateFields = await tx.run(
                SELECT.from('excel.validator.TemplateFields')
                    .where({ template_ID })
                    .orderBy('position')
            );

            if (templateFields.length === 0) {
                return req.reject(400, "Selected template contains no fields.");
            }

            // Excel fájl beolvasása
            const buffer = await convertToBuffer(content);
            const workbook = XLSX.read(buffer, { type: 'buffer' });

            if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
                return req.reject(400, "Excel file contains no worksheets.");
            }

            const sheet = workbook.Sheets[workbook.SheetNames[0]];
            if (!sheet) {
                return req.reject(400, "Failed to read Excel worksheet.");
            }

            // Excel sorainak feldolgozása
            const matrix = XLSX.utils.sheet_to_json(sheet, {
                header: 1,
                defval: "",
                raw: false
            });

            if (matrix.length === 0) {
                return req.reject(400, "Excel file is empty.");
            }

            const headers = matrix[0].map(header => String(header).trim());
            const rows = matrix.slice(1).map(row => {
                const rowObject = {};
                headers.forEach((header, index) => {
                    if (header !== "") {
                        rowObject[header] = row[index] !== undefined ? row[index] : "";
                    }
                });
                return rowObject;
            });

            // Validáció
            const validationErrors = _validateDataset(rows, headers, templateFields);
            const hasErrors = validationErrors.length > 0;

            // Upload mentése
            const uploadId = cds.utils.uuid();
            const status = hasErrors ? 'HAS_ERRORS' : 'VALID';

            await tx.run(
                INSERT.into('excel.validator.Uploads').entries({
                    ID: uploadId,
                    template_ID,
                    fileName,
                    content: buffer,
                    rowsJson: JSON.stringify(rows),
                    status
                })
            );

            // Validációs hibák mentése
            if (hasErrors) {
                const errorEntries = validationErrors.map(error => ({
                    ID: cds.utils.uuid(),
                    upload_ID: uploadId,
                    ...error
                }));

                await tx.run(
                    INSERT.into('excel.validator.ValidationErrors').entries(errorEntries)
                );
            }

            // Frontend válasz
            return {
                ID: uploadId,
                template_ID,
                fileName,
                rowsJson: JSON.stringify(rows),
                status
            };

        } catch (error) {
            console.error("Excel processing error:", error);
            return req.reject(500, `Error processing file: ${error.message}`);
        }
    });

});

// Adatok validálása
function _validateDataset(rows, headers, templateFields) {
    const allowedFields = templateFields.map(field => field.name.trim());
    const validationErrors = [];

    rows.forEach((row, rowIndex) => {
        const rowNumber = rowIndex + 1;

        // Ismeretlen oszlopok keresése
        headers.forEach(columnName => {
            if (!allowedFields.includes(columnName)) {
                validationErrors.push({
                    columnName,
                    rowNumber,
                    cellValue: String(row[columnName] ?? ""),
                    errorType: 'UNKNOWN_COLUMN',
                    message: `Column '${columnName}' is not defined in the template.`
                });
            }
        });

        // Szabályok ellenőrzése
        templateFields.forEach(field => {
            const rawValue = row[field.name];
            const valueString = rawValue !== undefined && rawValue !== null ? String(rawValue).trim() : "";

            // Kötelező mezők ellenőrzése
            if (field.required && valueString === "") {
                validationErrors.push({
                    columnName: field.name,
                    rowNumber,
                    cellValue: valueString,
                    errorType: 'REQUIRED_FIELD',
                    message: `Field '${field.name}' is required.`
                });
                return;
            }

            if (valueString === "") return;

            // Regex ellenőrzése
            if (field.regex) {
                try {
                    const regex = new RegExp(field.regex);
                    if (!regex.test(valueString)) {
                        validationErrors.push({
                            columnName: field.name,
                            rowNumber,
                            cellValue: valueString,
                            errorType: 'REGEX_MISMATCH',
                            message: `Value of '${field.name}' does not match the required pattern.`
                        });
                    }
                } catch (err) {
                    console.error(`Invalid Regex pattern configuration: ${field.regex}`);
                }
            }

            // Szám típus ellenőrzése
            if (field.dataType === 'Number' && isNaN(Number(valueString))) {
                validationErrors.push({
                    columnName: field.name,
                    rowNumber,
                    cellValue: valueString,
                    errorType: 'TYPE_MISMATCH',
                    message: `Value of '${field.name}' must be a valid number.`
                });
            }
        });
    });

    return validationErrors;
}