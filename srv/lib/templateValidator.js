import { InputError } from './InputError.js';
import { limits } from './validationLimits.js';

const dataTypes = new Set(['String', 'Number', 'Date', 'Boolean']);

export function headerKey(name) {
    return name.trim().toLowerCase();
}

export function compileFields(fields) {
    if (!Array.isArray(fields) || !fields.length) {
        throw new InputError('Add at least one template field.');
    }
    if (fields.length > limits.columns) {
        throw new InputError(`A template can contain at most ${limits.columns} fields.`);
    }

    const names = new Set();
    return fields.map(field => {
        const name = typeof field?.name === 'string' ? field.name.trim() : '';
        if (!name || name.length > 100) {
            throw new InputError('Field names must contain 1–100 characters.');
        }
        const key = headerKey(name);
        if (names.has(key)) throw new InputError('Field names must be unique.');
        names.add(key);
        if (!dataTypes.has(field.dataType)) {
            throw new InputError(`Unsupported data type for '${name}'.`);
        }
        if (field.required != null && typeof field.required !== 'boolean') {
            throw new InputError(`Required must be a Boolean for '${name}'.`);
        }
        const pattern = field.regex ?? '';
        if (typeof pattern !== 'string' || pattern.length > 500) {
            throw new InputError(`Regular expression for '${name}' must be at most 500 characters.`);
        }
        let regex = null;
        if (pattern) {
            try {
                regex = new RegExp(pattern);
            } catch {
                throw new InputError(`Invalid regular expression for '${name}'.`);
            }
        }
        return { name, key, dataType: field.dataType, required: field.required === true, regex };
    });
}

export function validateTemplate(data, creating = false) {
    if (creating || Object.hasOwn(data, 'name')) {
        if (typeof data.name !== 'string' || !data.name.trim() || data.name.trim().length > 100) {
            throw new InputError('Template name must contain 1–100 characters.');
        }
        data.name = data.name.trim();
    }
    if (data.description != null && (typeof data.description !== 'string' || data.description.length > 500)) {
        throw new InputError('Template description must be at most 500 characters.');
    }
    if (creating || Object.hasOwn(data, 'fields')) {
        const compiled = compileFields(data.fields);
        data.fields.forEach((field, index) => {
            field.name = compiled[index].name;
            field.position = index + 1;
        });
    }
}
