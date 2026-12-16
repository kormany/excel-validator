sap.ui.define([
    "sap/ui/model/json/JSONModel",
    "sap/m/Label",
    "sap/m/Text",
    "sap/m/Column",
    "sap/m/ColumnListItem"
], function (JSONModel, Label, Text, Column, ColumnListItem) {
    "use strict";

    const pageSize = 50;

    function indexErrors(errors) {
        const columns = new Set();
        const cells = new Map();
        for (const error of errors) {
            columns.add(error.columnName);
            const row = Number(error.rowNumber);
            if (!cells.has(row)) cells.set(row, new Map());
            const rowErrors = cells.get(row);
            if (!rowErrors.has(error.columnName)) rowErrors.set(error.columnName, []);
            rowErrors.get(error.columnName).push(error.message);
        }
        return { columns, cells };
    }

    return class ValidationTable {
        constructor(table) {
            this.table = table;
            this.model = new JSONModel();
            this.clear();
        }

        clear() {
            this.rows = [];
            this.columns = [];
            this.errors = indexErrors([]);
            this.table.destroyItems();
            this.table.destroyColumns();
            this.model.setData({ visible: false, range: "", hasPrevious: false, hasNext: false });
        }

        show(rows, errors) {
            this.clear();
            this.rows = rows;
            this.columns = rows.length ? Object.keys(rows[0]) : [];
            this.errors = indexErrors(errors);
            const headerErrors = this.errors.cells.get(0);
            for (const name of headerErrors?.keys() || []) {
                if (!this.columns.includes(name)) this.columns.push(name);
            }
            for (const name of this.columns) {
                const header = new Label();
                header.setText(name);
                if (this.errors.columns.has(name)) header.addStyleClass("validationError");
                const messages = headerErrors?.get(name);
                if (messages?.length) header.setTooltip(messages.join("\n"));
                this.table.addColumn(new Column({ header }));
            }
            this.showPage(0);
        }

        showPage(page) {
            if (!this.columns.length || !this.rows.length) return;
            const lastPage = Math.ceil(this.rows.length / pageSize) - 1;
            this.page = Math.max(0, Math.min(page, lastPage));
            const start = this.page * pageSize;
            const end = Math.min(start + pageSize, this.rows.length);
            this.table.destroyItems();

            for (let index = start; index < end; index++) {
                const row = this.rows[index];
                const rowErrors = this.errors.cells.get(index + 1);
                const cells = this.columns.map(name => {
                    const cell = new Text();
                    const present = Object.prototype.hasOwnProperty.call(row, name);
                    cell.setText(present ? String(row[name] ?? "") : "");
                    const messages = rowErrors?.get(name) || [];
                    const columnMessages = present ? this.errors.cells.get(0)?.get(name) || [] : [];
                    if (messages.length || columnMessages.length) {
                        cell.setTooltip([...messages, ...columnMessages].join("\n"));
                        cell.addStyleClass("validationError");
                    }
                    return cell;
                });
                this.table.addItem(new ColumnListItem({ cells }));
            }

            this.model.setData({
                visible: true,
                range: `${start + 1}–${end} / ${this.rows.length}`,
                hasPrevious: this.page > 0,
                hasNext: this.page < lastPage
            });
        }

        previousPage() { this.showPage(this.page - 1); }
        nextPage() { this.showPage(this.page + 1); }
    };
});
