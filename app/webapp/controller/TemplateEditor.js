sap.ui.define([
    "sap/ui/core/Fragment",
    "sap/ui/model/json/JSONModel",
    "sap/m/MessageToast",
    "../service/ExcelApi",
    "../util/TemplateDraft"
], function (Fragment, JSONModel, MessageToast, ExcelApi, TemplateDraft) {
    "use strict";

    return class TemplateEditor {
        constructor(view, onSaved) {
            this.view = view;
            this.onSaved = onSaved;
        }

        async open(template) {
            const dialog = await this.getDialog();
            const draft = TemplateDraft.create(template);
            this.model = new JSONModel(draft);
            this.updateSizeLimit();
            dialog.setModel(this.model, "editModel");
            dialog.setTitle(draft.ID ? "Edit Template" : "New Template");
            dialog.open();
        }

        async getDialog() {
            if (!this.dialog) {
                this.dialog = await Fragment.load({
                    id: this.view.getId(),
                    name: "excelvalidator.view.TemplateDialog",
                    controller: this
                });
                this.view.addDependent(this.dialog);
                this.dialog.attachAfterClose(() => {
                    this.dialog.setModel(null, "editModel");
                    this.model?.destroy();
                    this.model = null;
                });
            }
            return this.dialog;
        }

        updateSizeLimit() {
            this.model.setSizeLimit(Math.max(100, this.model.getProperty("/fields").length));
        }

        onAddField() {
            const fields = this.model.getProperty("/fields");
            if (fields.length >= 100) return MessageToast.show("A template can contain at most 100 fields.");
            this.model.setSizeLimit(Math.max(100, fields.length + 1));
            this.model.setProperty("/fields", [...fields, TemplateDraft.createField()]);
        }

        onRemoveField(event) {
            const path = event.getSource().getBindingContext("editModel").getPath();
            const index = Number(path.split("/").pop());
            const fields = this.model.getProperty("/fields");
            this.model.setProperty("/fields", fields.filter((_, i) => i !== index));
        }

        onCloseTemplateDialog() {
            this.dialog.close();
        }

        async onSaveTemplate() {
            if (this.dialog.getBusy()) return;
            const draft = this.model.getData();
            const error = TemplateDraft.validate(draft);
            if (error) {
                MessageToast.show(error);
                return;
            }

            this.dialog.setBusy(true);
            let saved;
            try {
                saved = await ExcelApi.saveTemplate(draft.ID, TemplateDraft.toPayload(draft));
            } catch (error) {
                console.error("Template save failed:", error);
                MessageToast.show(error.userMessage || "Error saving template.");
                return;
            } finally {
                this.dialog.setBusy(false);
            }

            this.dialog.close();
            MessageToast.show(draft.ID ? "Template updated successfully." : "Template created successfully.");
            await this.onSaved(draft.ID || saved?.ID);
        }
    };
});
