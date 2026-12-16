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

        const names = draft.fields.map(field => field.name.trim());
        if (names.some(name => !name)) return "All fields must have a name.";
        if (new Set(names.map(name => name.toLowerCase())).size !== names.length) {
            return "Field names must be unique.";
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
