sap.ui.define([], function () {
    "use strict";

    const servicePath = "/odata/v4/excel/";

    async function request(url, method = "GET", data) {
        const options = { method };
        if (data !== undefined) {
            options.headers = { "Content-Type": "application/json" };
            options.body = JSON.stringify(data);
        }

        const response = await fetch(url, options);
        const body = await response.text();
        if (!response.ok) {
            const error = new Error(`${method} request failed (${response.status}).`);
            if ([400, 405, 413, 422, 503].includes(response.status)) {
                try {
                    const message = JSON.parse(body)?.error?.message;
                    if (typeof message === "string") error.userMessage = message;
                } catch { /* The server may return a non-JSON error response. */ }
                if (response.status === 413 && !error.userMessage) error.userMessage = "The upload is too large.";
            }
            throw error;
        }
        return body ? JSON.parse(body) : null;
    }

    async function readCollection(resource) {
        let url = new URL(servicePath + resource, window.location.origin);
        const entries = [];

        while (url) {
            const page = await request(url.href);
            for (const entry of page.value) {
                entries.push(entry);
            }

            const nextLink = page["@odata.nextLink"];
            url = nextLink ? new URL(nextLink, url) : null;
            if (url && (url.origin !== window.location.origin || !url.pathname.startsWith(servicePath))) {
                throw new Error("Unexpected OData continuation URL.");
            }
        }

        return entries;
    }

    function entityPath(entity, id) {
        return `${servicePath}${entity}(${encodeURIComponent(id)})`;
    }

    return {
        getTemplates() {
            return readCollection("Templates?$expand=fields");
        },

        saveTemplate(id, template) {
            return id
                ? request(entityPath("Templates", id), "PATCH", template)
                : request(servicePath + "Templates", "POST", template);
        },

        deleteTemplate(id) {
            return request(entityPath("Templates", id), "DELETE");
        },

        getUploads(templateId) {
            const filter = encodeURIComponent(`template_ID eq ${templateId}`);
            return readCollection(`Uploads?$filter=${filter}&$select=ID,fileName,status`);
        },

        uploadFile(templateId, fileName, content) {
            return request(servicePath + "Uploads", "POST", {
                template_ID: templateId, fileName, content
            });
        },

        deleteUpload(id) {
            return request(entityPath("Uploads", id), "DELETE");
        },

        async getUploadRows(id) {
            const upload = await request(entityPath("Uploads", id) + "?$select=rowsJson");
            if (!upload.rowsJson) {
                throw new Error("No saved Excel data found for this file.");
            }
            return JSON.parse(upload.rowsJson);
        },

        getValidationErrors(id) {
            const filter = encodeURIComponent(`upload_ID eq ${id}`);
            return readCollection(`ValidationErrors?$filter=${filter}&$select=rowNumber,columnName,message`);
        }
    };
});
