# Excel Validator

A template-based Excel validation web application built with SAP CAP and SAPUI5. Originally developed for a university SAP Programming course.

## Features

- Create, edit and delete validation templates with configurable column definitions.
- Upload `.xlsx` files and validate their first worksheet against a selected template.
- Check required values, numeric values and regular expressions.
- View uploaded data with cell-level validation errors and unexpected column headers highlighted.
- Store and delete uploaded files within the current application session.

## Technology stack

- Node.js and SAP Cloud Application Programming Model (CAP)
- CDS and OData V4
- SAPUI5 (Horizon theme)
- SQLite (in-memory)
- SheetJS (`xlsx`)

## Run locally

Requirements: Node.js 24 LTS (the locked CAP version requires Node.js >= 22.12), npm and internet access to install dependencies and load SAPUI5 from its public CDN. No SAP BTP Trial account, Business Application Studio or separate database server is required.

From the directory containing `package.json`:

```sh
npm ci
npm start
```

Open <http://localhost:4004/webapp/index.html> in your browser. The CAP index is available at <http://localhost:4004/> and the templates endpoint at <http://localhost:4004/odata/v4/excel/Templates>.

Stop the server with `Ctrl+C`. For another port, for example, use `npm start -- --port 4005` and open the corresponding URL.

For automatic server restarts during development, optionally install the CAP development kit (`npm install -g @sap/cds-dk@10`) and run `cds watch` from the project directory.

The SQLite database is in memory. The initial templates are loaded from `db/data/`, and changes and uploads are lost when the server stops.

## Sample files

Choose the corresponding template, upload a sample and open its data to inspect the validation result.

| Template | Sample | Expected result |
| --- | --- | --- |
| Products | `samples/products-valid.xlsx` | No validation errors under the current rules |
| Employees | `samples/employees-invalid.xlsx` | Validation errors |
| Customers | `samples/customers-invalid.xlsx` | Validation errors |

## Project structure

```text
app/          OData service definition and SAPUI5 web application
db/           CDS data model and initial CSV data
srv/          Excel upload and validation service
samples/      Example Excel files
```

## Current limitations

This version preserves the original university implementation. Date and Boolean validation are incomplete, and large spreadsheets may not be handled efficiently. Data is not persisted between restarts. The original dependencies, including the legacy `xlsx` package, have been retained for reproducibility; review and update them before processing untrusted files. This is a local development/demo application, not a production-ready public service.

## Authors

- Kormány István
- Spengler Kíra Zoé
