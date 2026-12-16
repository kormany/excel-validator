export function validateDataset(rows, headers, templateFields) {
    const allowedFields = new Set(templateFields.map(field => field.name.trim()));
    const validationErrors = [];

    for (const [rowIndex, row] of rows.entries()) {
        const rowNumber = rowIndex + 1;

        for (const columnName of headers) {
            if (!allowedFields.has(columnName)) {
                validationErrors.push({
                    columnName,
                    rowNumber,
                    cellValue: String(row[columnName] ?? ''),
                    errorType: 'UNKNOWN_COLUMN',
                    message: `Column '${columnName}' is not defined in the template.`
                });
            }
        }

        for (const field of templateFields) {
            validationErrors.push(...validateField(row, rowNumber, field));
        }
    }

    return validationErrors;
}

function validateField(row, rowNumber, field) {
    const cellValue = String(row[field.name] ?? '').trim();
    const cell = { columnName: field.name, rowNumber, cellValue };

    if (cellValue === '') {
        if (!field.required) {
            return [];
        }

        return [{
            ...cell,
            errorType: 'REQUIRED_FIELD',
            message: `Field '${field.name}' is required.`
        }];
    }

    const errors = [];

    if (field.regex) {
        try {
            const regex = new RegExp(field.regex);
            if (!regex.test(cellValue)) {
                errors.push({
                    ...cell,
                    errorType: 'REGEX_MISMATCH',
                    message: `Value of '${field.name}' does not match the required pattern.`
                });
            }
        } catch {
            console.error(`Invalid Regex pattern configuration: ${field.regex}`);
        }
    }

    if (field.dataType === 'Number' && isNaN(Number(cellValue))) {
        errors.push({
            ...cell,
            errorType: 'TYPE_MISMATCH',
            message: `Value of '${field.name}' must be a valid number.`
        });
    }

    return errors;
}
