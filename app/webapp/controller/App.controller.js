sap.ui.define([
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/m/MessageToast",
    "sap/m/MessageBox",
    "./TemplateEditor",
    "../service/ExcelApi",
    "../util/ValidationTable"
], function (Controller, JSONModel, MessageToast, MessageBox, TemplateEditor, ExcelApi, ValidationTable) {
    "use strict";

    function confirmDeletion(message, title) {
        return new Promise(resolve => MessageBox.confirm(message, {
            title,
            actions: [MessageBox.Action.DELETE, MessageBox.Action.CANCEL],
            emphasizedAction: MessageBox.Action.DELETE,
            onClose: action => resolve(action === MessageBox.Action.DELETE)
        }));
    }

    function readFile(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result.split(",")[1]);
            reader.onerror = () => reject(reader.error);
            reader.onabort = () => reject(new Error("File reading was cancelled."));
            reader.readAsDataURL(file);
        });
    }

    return Controller.extend("excelvalidator.controller.App", {
        onInit() {
            this._sizeLimit = 100;
            this._model = new JSONModel({ templates: [], selectedId: "", fields: [], uploads: [] });
            this.getView().setModel(this._model, "templateModel");
            this._resultTable = new ValidationTable(this.byId("fileDataTable"));
            this.getView().setModel(this._resultTable.model, "resultModel");
            this._editor = new TemplateEditor(this.getView(), id =>
                this._run(() => this._loadTemplates(id), "Error refreshing templates."));
            this._run(() => this._loadTemplates(), "Error loading templates.");
        },

        async _run(operation, errorMessage) {
            const page = this.byId("mainPage");
            if (page.getBusy()) return;
            page.setBusy(true);
            try {
                await operation();
            } catch (error) {
                console.error(errorMessage, error);
                MessageToast.show(error.userMessage || errorMessage);
            } finally {
                page.setBusy(false);
            }
        },

        _setList(path, entries) {
            if (entries.length > this._sizeLimit) {
                this._sizeLimit = entries.length;
                this._model.setSizeLimit(this._sizeLimit);
            }
            this._model.setProperty(path, entries);
        },

        _selectedTemplate() {
            const id = this._model.getProperty("/selectedId");
            return this._model.getProperty("/templates").find(template => template.ID === id);
        },

        async _loadTemplates(preferredId = this._model.getProperty("/selectedId")) {
            const templates = await ExcelApi.getTemplates();
            this._setList("/templates", templates);
            const selected = templates.find(template => template.ID === preferredId) || templates[0];
            await this._selectTemplate(selected?.ID || "");
        },

        async _selectTemplate(id) {
            this._model.setProperty("/selectedId", id);
            this._setList("/fields", this._selectedTemplate()?.fields || []);
            this._resultTable.clear();
            await this._loadUploads();
        },

        async _loadUploads() {
            const id = this._model.getProperty("/selectedId");
            this._setList("/uploads", []);
            if (id) this._setList("/uploads", await ExcelApi.getUploads(id));
        },

        onTemplateChange(event) {
            const id = event.getSource().getSelectedKey();
            return this._run(() => this._selectTemplate(id), "Error loading uploads.");
        },

        onCreateTemplate() {
            return this._run(() => this._editor.open(), "Error opening template editor.");
        },

        onEditTemplate() {
            const template = this._selectedTemplate();
            if (!template) return MessageToast.show("Select a template first.");
            return this._run(() => this._editor.open(template), "Error opening template editor.");
        },

        async onDeleteTemplate() {
            const template = this._selectedTemplate();
            if (!template) return MessageToast.show("Select a template first.");
            if (!await confirmDeletion("Are you sure you want to delete this template?", "Delete Template")) return;

            return this._run(async () => {
                await ExcelApi.deleteTemplate(template.ID);
                MessageToast.show("Template deleted successfully.");
                await this._loadTemplates();
            }, "Error deleting or refreshing templates.");
        },

        onFileChange(event) {
            this._file = event.getParameter("files")?.[0] || null;
        },

        onUploadFile() {
            const template = this._selectedTemplate();
            if (!template) return MessageToast.show("Choose a template first.");
            const uploader = this.byId("excelFileUploader");
            const file = this._file;
            if (!file || !uploader.getValue()) return MessageToast.show("Choose a file to upload.");
            if (!file.name.toLowerCase().endsWith(".xlsx")) {
                return MessageToast.show("You can only upload .xlsx files.");
            }

            if (file.size > 5 * 1024 * 1024) return MessageToast.show("Excel files must not exceed 5 MiB.");
            return this._run(async () => {
                const content = await readFile(file);
                await ExcelApi.uploadFile(template.ID, file.name, content);
                MessageToast.show("File uploaded successfully.");
                uploader.clear();
                this._file = null;
                await this._loadUploads();
            }, "Error uploading or refreshing files.");
        },

        async onDeleteUpload(event) {
            const upload = event.getSource().getBindingContext("templateModel").getObject();
            if (!upload?.ID) return;
            if (!await confirmDeletion("Are you sure you want to delete this Excel file?", "Delete Excel File")) return;

            return this._run(async () => {
                await ExcelApi.deleteUpload(upload.ID);
                this._resultTable.clear();
                MessageToast.show("File deleted successfully.");
                await this._loadUploads();
            }, "Error deleting or refreshing files.");
        },

        onSelectUpload(event) {
            const upload = event.getSource().getBindingContext("templateModel").getObject();
            if (!upload?.ID) return MessageToast.show("File ID not found.");

            return this._run(async () => {
                this._resultTable.clear();
                const [rows, errors] = await Promise.all([
                    ExcelApi.getUploadRows(upload.ID),
                    ExcelApi.getValidationErrors(upload.ID)
                ]);
                if (!rows.length || !Object.keys(rows[0]).length) {
                    return MessageToast.show("The file contains no displayable data.");
                }
                this._resultTable.show(rows, errors);
                MessageToast.show(`Data displayed for file: ${upload.fileName}`);
            }, "Error displaying file data.");
        },

        onPreviousPage() { this._resultTable.previousPage(); },
        onNextPage() { this._resultTable.nextPage(); }
    });
});
