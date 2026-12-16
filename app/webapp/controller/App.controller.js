sap.ui.define([
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/m/MessageToast",
    "sap/ui/core/Fragment",
    "sap/m/MessageBox",
    "sap/m/Label",
    "sap/m/Text",
    "sap/m/Column",
    "sap/m/ColumnListItem"
], function (Controller, JSONModel, MessageToast, Fragment, MessageBox, Label, Text, Column, ColumnListItem) {
    "use strict";

    return Controller.extend("excelvalidator.controller.App", {

        onInit: function () {
            this.getView().setModel(
                new JSONModel({
                    templates: [],
                    fields: [],
                    uploads: []
                }),
                "templateModel"
            );

            this._loadTemplates();
            this.getView().addEventDelegate({
                onAfterRendering: function () {
                    document.activeElement.blur();
                }
            });
        },

        onAfterRendering: function () {
            const oPage = this.byId("mainPage");

            if (oPage) {
                oPage.scrollTo(0, 0, 0);
            }
        },

        _loadTemplates: async function () {
            try {
                const response = await fetch("/odata/v4/excel/Templates?$expand=fields");

                if (!response.ok) {
                    throw new Error("Failed to load templates.");
                }

                const data = await response.json();
                const model = this.getView().getModel("templateModel");
                model.setProperty("/templates", data.value);

                const select = this.byId("templateSelect");
                select.bindItems({
                    path: "templateModel>/templates",
                    template: new sap.ui.core.Item({
                        key: "{templateModel>ID}",
                        text: "{templateModel>name}"
                    })
                });

                if (data.value.length > 0) {
                    const firstId = data.value[0].ID;
                    select.setSelectedKey(firstId);
                    this._displayFields(data.value[0].fields || []);
                    await this._loadUploadsForTemplate(firstId);
                }

            } catch (error) {
                console.error("Error loading templates:", error);
                MessageToast.show("Error loading templates.");
            }
        },

        onTemplateChange: async function (event) {
            const selectedKey = event.getSource().getSelectedKey();
            const templates = this.getView()
                .getModel("templateModel")
                .getProperty("/templates");

            const selectedTemplate = templates.find(
                template => template.ID === selectedKey
            );

            this._displayFields(selectedTemplate?.fields || []);
            this._resetDataTable();
            await this._loadUploadsForTemplate(selectedKey);
        },

        _resetDataTable: function () {
            const table = this.byId("fileDataTable");
            if (table) {
                table.destroyColumns();
                table.destroyItems();
            }
        },

        _loadUploadsForTemplate: async function (templateId) {
            try {
                const response = await fetch(`/odata/v4/excel/Uploads?$filter=template_ID eq ${templateId}`);
                if (!response.ok) {
                    throw new Error("Failed to load uploads.");
                }
                
                const data = await response.json();
                this.getView().getModel("templateModel").setProperty("/uploads", data.value);
            } catch (error) {
                console.error("Error loading uploads:", error);
            }
        },

        _displayFields: function (fields) {
            this.getView()
                .getModel("templateModel")
                .setProperty("/fields", fields);
        },

        onCreateTemplate: async function () {
            const model = new JSONModel({
                ID: null,
                name: "",
                description: "",
                fields: []
            });

            this.getView().setModel(model, "editModel");

            await this._ensureTemplateDialog();
            this._templateDialog.setTitle("New Template");
            this._templateDialog.open();
        },

        onAddField: function () {
            const model = this.getView().getModel("editModel");
            const fields = model.getProperty("/fields");

            fields.push({
                name: "",
                dataType: "String",
                required: false,
                regex: "",
                position: fields.length + 1
            });

            model.setProperty("/fields", fields);
        },

        onRemoveField: function (event) {
            const context = event.getSource().getBindingContext("editModel");
            const path = context.getPath();
            const index = Number(path.split("/").pop());

            const model = this.getView().getModel("editModel");
            const fields = model.getProperty("/fields");

            fields.splice(index, 1);
            model.setProperty("/fields", fields);
        },

        onCloseTemplateDialog: function () {
            if (this._templateDialog) {
                this._templateDialog.close();
            }
        },

        onSaveTemplate: async function () {
            const model = this.getView().getModel("editModel");
            const id = model.getProperty("/ID");
            const name = model.getProperty("/name").trim();
            const description = model.getProperty("/description");
            const fields = model.getProperty("/fields");

            if (!name) {
                MessageToast.show("Template name is required.");
                return;
            }

            if (fields.length === 0) {
                MessageToast.show("Add at least one field.");
                return;
            }

            const fieldNames = fields.map(field => field.name.trim());

            if (fieldNames.some(fieldName => !fieldName)) {
                MessageToast.show("All fields must have a name.");
                return;
            }

            if (new Set(fieldNames.map(fieldName => fieldName.toLowerCase())).size !== fieldNames.length) {
                MessageToast.show("Field names must be unique.");
                return;
            }

            const payload = {
                name: name,
                description: description,
                fields: fields.map((field, index) => ({
                    ...(field.ID ? { ID: field.ID } : {}),
                    name: field.name.trim(),
                    dataType: field.dataType,
                    required: field.required,
                    regex: field.regex || null,
                    position: index + 1
                }))
            };

            try {
                const url = id ? `/odata/v4/excel/Templates(${id})` : "/odata/v4/excel/Templates";
                const response = await fetch(url, {
                    method: id ? "PATCH" : "POST",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify(payload)
                });

                if (!response.ok) {
                    throw new Error(await response.text());
                }

                this._templateDialog.close();
                MessageToast.show(id ? "Template updated successfully." : "Template created successfully.");

                await this._loadTemplates();

                if (id) {
                    this.byId("templateSelect").setSelectedKey(id);
                    const updatedTemplate = this.getView()
                        .getModel("templateModel")
                        .getProperty("/templates")
                        .find(template => template.ID === id);

                    this._displayFields(updatedTemplate?.fields || []);
                }

            } catch (error) {
                console.error("Template save failed:", error);
                MessageToast.show("Error saving template.");
            }
        },

        onEditTemplate: async function () {
            const selectedKey = this.byId("templateSelect").getSelectedKey();

            if (!selectedKey) {
                MessageToast.show("Select a template first.");
                return;
            }

            const templates = this.getView()
                .getModel("templateModel")
                .getProperty("/templates");

            const selectedTemplate = templates.find(
                template => template.ID === selectedKey
            );

            if (!selectedTemplate) {
                MessageToast.show("Template not found.");
                return;
            }

            const editModel = new JSONModel({
                ID: selectedTemplate.ID,
                name: selectedTemplate.name,
                description: selectedTemplate.description || "",
                fields: (selectedTemplate.fields || []).map(field => ({ ...field }))
            });

            this.getView().setModel(editModel, "editModel");

            await this._ensureTemplateDialog();
            this._templateDialog.setTitle("Edit Template");
            this._templateDialog.open();
        },

        onDeleteTemplate: function () {
            const selectedKey = this.byId("templateSelect").getSelectedKey();

            if (!selectedKey) {
                MessageToast.show("Select a template first.");
                return;
            }

            MessageBox.confirm(
                "Are you sure you want to delete this template?",
                {
                    title: "Delete Template",
                    actions: [MessageBox.Action.DELETE, MessageBox.Action.CANCEL],
                    emphasizedAction: MessageBox.Action.DELETE,
                    onClose: async (action) => {
                        if (action !== MessageBox.Action.DELETE) {
                            return;
                        }

                        try {
                            const response = await fetch(
                                `/odata/v4/excel/Templates(${selectedKey})`,
                                { method: "DELETE" }
                            );

                            if (!response.ok) {
                                throw new Error(await response.text());
                            }

                            MessageToast.show("Template deleted successfully.");
                            await this._loadTemplates();

                        } catch (error) {
                            console.error("Template deletion failed:", error);
                            MessageToast.show("Error deleting template.");
                        }
                    }
                }
            );
        },

        _ensureTemplateDialog: async function () {
            if (!this._templateDialog) {
                this._templateDialog = await Fragment.load({
                    id: this.getView().getId(),
                    name: "excelvalidator.view.TemplateDialog",
                    controller: this
                });
                this.getView().addDependent(this._templateDialog);
            }
        },

        onUploadFile: async function () {
            const fileUploader = this.byId("excelFileUploader");
            const select = this.byId("templateSelect");
            const templateId = select.getSelectedKey();

            if (!templateId) {
                MessageToast.show("Choose a template first.");
                return;
            }

            if (!fileUploader.getValue()) {
                MessageToast.show("Choose a file to upload.");
                return;
            }

            const domRef = fileUploader.getFocusDomRef();
            const file = domRef?.files?.[0];

            if (!file) {
                MessageToast.show("No file selected.");
                return;
            }

            if (!file.name.toLowerCase().endsWith(".xlsx")) {
                MessageToast.show("You can only upload .xlsx files.");
                return;
            }

            const reader = new FileReader();
            reader.onload = async (e) => {
                const base64Content = e.target.result.split(",")[1];

                const payload = {
                    template_ID: templateId,
                    fileName: file.name,
                    content: base64Content
                };

                try {
                    const response = await fetch(`/odata/v4/excel/Uploads`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify(payload)
                    });

                    if (!response.ok) {
                        throw new Error(await response.text());
                    }

                    MessageToast.show("File uploaded successfully.");
                    fileUploader.clear();
                    await this._loadUploadsForTemplate(templateId);

                } catch (error) {
                    console.error("Excel upload error:", error);
                    MessageToast.show("Error during file upload.");
                }
            };

            reader.readAsDataURL(file);
        },

        onDeleteUpload: async function (event) {
            const button = event.getSource();
            const context = button.getBindingContext("templateModel");
            const uploadData = context.getObject();

            if (!uploadData || !uploadData.ID) {
                return;
            }

            MessageBox.confirm("Are you sure you want to delete this Excel file?", {
                title: "Delete Excel File",
                actions: [MessageBox.Action.DELETE, MessageBox.Action.CANCEL],
                emphasizedAction: MessageBox.Action.DELETE,
                onClose: async (action) => {
                    if (action !== MessageBox.Action.DELETE) {
                        return;
                    }

                    try {
                        const response = await fetch(`/odata/v4/excel/Uploads(${uploadData.ID})`, {
                            method: "DELETE"
                        });

                        if (!response.ok) {
                            throw new Error("Failed to delete upload.");
                        }

                        MessageToast.show("File deleted successfully.");
                        const selectedKey = this.byId("templateSelect").getSelectedKey();
                        await this._loadUploadsForTemplate(selectedKey);
                        this._resetDataTable();

                    } catch (error) {
                        console.error("Deletion error:", error);
                        MessageToast.show("Error deleting file.");
                    }
                }
            });
        },
        
        onSelectUpload: async function (event) {
            const button = event.getSource();
            const context = button.getBindingContext("templateModel");
            const upload = context.getObject();

            if (!upload || !upload.ID) {
                MessageToast.show("File ID not found.");
                return;
            }

            const table = this.byId("fileDataTable");

            try {
                this._resetDataTable();

                const [rows, errors] = await Promise.all([
                    this._fetchUploadData(upload.ID),
                    this._fetchValidationErrors(upload.ID)
                ]);

                const excelColumns = rows.length > 0 ? Object.keys(rows[0]) : [];

                if (excelColumns.length === 0) {
                    MessageToast.show("The file contains no displayable data.");
                    return;
                }

                this._buildTableColumns(table, excelColumns, errors);
                this._buildTableRows(table, rows, excelColumns, errors);

                MessageToast.show(`Data displayed for file: ${upload.fileName}`);
                console.log("Displayed Excel Data:", rows);
                console.log("Validation Errors:", errors);

            } catch (error) {
                console.error("Error displaying Excel data:", error);
                MessageToast.show("Error occurred while displaying file data.");
            }
        },

        _fetchUploadData: async function (uploadId) {
            const response = await fetch(`/odata/v4/excel/Uploads(${uploadId})`);
            if (!response.ok) {
                throw new Error("Failed to fetch uploaded file data.");
            }
            const data = await response.json();
            if (!data.rowsJson) {
                throw new Error("No saved Excel data found for this file.");
            }
            return JSON.parse(data.rowsJson);
        },

        _fetchValidationErrors: async function (uploadId) {
            const response = await fetch(`/odata/v4/excel/ValidationErrors?$filter=upload_ID eq ${uploadId}`);
            if (!response.ok) {
                throw new Error("Failed to fetch validation errors.");
            }
            const data = await response.json();
            return data.value || [];
        },

        _applyErrorStyling: function (control) {
            control.addEventDelegate({
                onAfterRendering: function () {
                    const dom = this.getDomRef();
                    if (dom) {
                        dom.style.color = "red";
                        dom.style.fontWeight = "bold";
                    }
                }
            }, control);
        },

        _buildTableColumns: function (table, excelColumns, errors) {
            excelColumns.forEach(columnName => {
                const columnHasError = errors.some(error => error.columnName === columnName);
                
                const header = new Label({
                    text: columnName
                });

                if (columnHasError) {
                    this._applyErrorStyling(header);
                }

                table.addColumn(new Column({
                    header: header
                }));
            });
        },

        _buildTableRows: function (table, rows, excelColumns, errors) {
            rows.forEach((row, rowIndex) => {
                const cells = [];

                excelColumns.forEach(columnName => {
                    const value = (row[columnName] !== undefined && row[columnName] !== null)
                        ? String(row[columnName])
                        : "";

                    const cellErrors = errors.filter(error =>
                        Number(error.rowNumber) === rowIndex + 1 &&
                        error.columnName === columnName
                    );

                    const cell = new Text({
                        text: value,
                        tooltip: cellErrors.map(error => error.message).join("\n")
                    });

                    if (cellErrors.length > 0) {
                        this._applyErrorStyling(cell);
                    }

                    cells.push(cell);
                });

                table.addItem(new ColumnListItem({
                    cells: cells
                }));
            });
        }
    });
});