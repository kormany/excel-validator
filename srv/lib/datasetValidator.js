import { compileFields, headerKey } from './templateValidator.js';
import { InputError } from './InputError.js';
import { limits } from './validationLimits.js';

const decimalPattern = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

function isDate(text) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || text.startsWith('0000-')) return false;
    const date = new Date(`${text}T00:00:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === text;
}

function matchesType(cell, text, dataType) {
    switch (dataType) {
        case 'String': return true;
        case 'Number': return cell.type === 'n'
            ? Number.isFinite(cell.value)
            : (cell.type === 's' || cell.type === 'str') && decimalPattern.test(text) && Number.isFinite(Number(text));
        case 'Date': return cell.type === 'd'
            ? cell.value instanceof Date && Number.isFinite(cell.value.getTime())
            : (cell.type === 's' || cell.type === 'str') && isDate(text);
        case 'Boolean': return cell.type === 'b' ||
            ((cell.type === 's' || cell.type === 'str') && /^(true|false)$/i.test(text));
        default: return false;
    }
}

export function validateDataset(rows, headers, templateFields) {
    const fields = compileFields(templateFields);
    const fieldsByName = new Map(fields.map(field => [field.key, field]));
    const present = new Set(headers.map(headerKey));
    const columns = headers.map(name => ({ name, field: fieldsByName.get(headerKey(name)) }));
    const errors = [];
    const displayRows = [];

    function addError(rowNumber, columnName, cellValue, errorType, message) {
        if (errors.length >= limits.errors) {
            throw new InputError(`Validation exceeds ${limits.errors} errors. Correct the file or split it into smaller files.`, 422);
        }
        errors.push({ rowNumber, columnName, cellValue, errorType, message });
    }

    for (const { name, field } of columns) {
        if (!field) addError(0, name, '', 'UNKNOWN_COLUMN', `Column '${name}' is not defined in the template.`);
    }
    for (const field of fields) {
        if (!present.has(field.key)) addError(0, field.name, '', 'MISSING_COLUMN', `Column '${field.name}' is missing from the worksheet.`);
    }

    let rowNumber = 0;
    for (const row of rows) {
        rowNumber++;
        const displayRow = Object.create(null);
        for (const [index, { name, field }] of columns.entries()) {
            const cell = row[index];
            displayRow[name] = cell.text;
            const text = cell.text.trim();
            if (cell.type === 'e') {
                addError(rowNumber, name, text, 'CELL_ERROR', `Excel reports an error in '${name}'.`);
                continue;
            }
            if (!field) continue;
            // A formatted numeric cell can look empty (e.g. a custom zero format).
            const empty = text === '' && (cell.value == null || typeof cell.value === 'string');
            if (empty) {
                if (field.required) addError(rowNumber, name, text, 'REQUIRED_FIELD', `Field '${name}' is required.`);
                continue;
            }
            if (!matchesType(cell, text, field.dataType)) {
                addError(rowNumber, name, text, 'TYPE_MISMATCH', `Value of '${name}' must be a valid ${field.dataType.toLowerCase()}.`);
            }
            if (field.regex && !field.regex.test(text)) {
                addError(rowNumber, name, text, 'REGEX_MISMATCH', `Value of '${name}' does not match the required pattern.`);
            }
        }
        displayRows.push(displayRow);
    }
    return { rowsJson: JSON.stringify(displayRows), errors };
}
