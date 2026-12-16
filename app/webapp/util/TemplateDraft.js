sap.ui.define([], function () {
    "use strict";

    function create(template = {}) {
        return {
            ID: template.ID || null,
            name: template.name || "",
            description: template.description || "",
            fields: (template.fields || []).map(field => ({ ...field }))
        };
    }

    function createField() {
        return { name: "", dataType: "String", required: false, regex: "" };
    }

    function validate(draft) {
        if (!draft.name.trim()) return "Template name is required.";
        if (!draft.fields.length) return "Add at least one field.";
        if (draft.fields.length > 100) return "A template can contain at most 100 fields.";

        const names = draft.fields.map(field => field.name.trim());
        if (names.some(name => !name)) return "All fields must have a name.";
        if (new Set(names.map(name => name.toLowerCase())).size !== names.length) {
            return "Field names must be unique.";
        }
        for (const field of draft.fields) {
            if (!field.regex) continue;
            try {
                new RegExp(field.regex);
            } catch {
                return `Invalid regular expression for '${field.name.trim()}'.`;
            }
        }
        return null;
    }

    function toPayload(draft) {
        return {
            name: draft.name.trim(),
            description: draft.description,
            fields: draft.fields.map((field, index) => ({
                ...(field.ID ? { ID: field.ID } : {}),
                name: field.name.trim(),
                dataType: field.dataType,
                required: field.required,
                regex: field.regex || null,
                position: index + 1
            }))
        };
    }

    return { create, createField, validate, toPayload };
});
