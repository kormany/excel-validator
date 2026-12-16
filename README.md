# Excel Validator

A template-based Excel validation web application built with SAP CAP and SAPUI5. Originally developed for a university SAP Programming course.

## Features

- Create, edit and delete validation templates with configurable column definitions.
- Upload `.xlsx` files and validate their first worksheet against a selected template.
- Check required values, numeric values and regular expressions.
- View uploaded data with cell-level validation errors and unexpected column headers highlighted.
- Persist templates, uploaded files and validation results in a local SQLite database.

## Technology stack

- Node.js and SAP Cloud Application Programming Model (CAP)
- CDS and OData V4
- SAPUI5 (Horizon theme)
- SQLite
- SheetJS (`xlsx`)

## Run locally

Requirements: Node.js 24 LTS (at least Node.js 22.12 for the locked CAP version), npm and internet access to install dependencies and load SAPUI5 from its public CDN. No SAP BTP Trial account, Business Application Studio or separate database server is required.

### First-time setup

From the directory containing `package.json`:

```sh
npm ci
npm install -g @sap/cds-dk@10
npm run db:deploy
npm start
```

The CAP development kit provides the `cds` command used to initialize the database. The deployment creates `excel-validator.sqlite` in the project root and loads the initial templates and their fields from `db/data/`.

Open <http://localhost:4004/webapp/index.html> in your browser. The CAP index is available at <http://localhost:4004/> and the templates endpoint at <http://localhost:4004/odata/v4/excel/Templates>.

### Subsequent runs

```sh
npm start
```

Stop the server with `Ctrl+C`. For automatic server restarts during development, use `cds watch`. To use another port, run `npm start -- --port 4005` and open the corresponding URL.

### Database

Templates, uploads and validation results are stored in `excel-validator.sqlite` and survive normal application restarts. The database and its SQLite sidecar files are excluded from Git.

Run `npm run db:deploy` only for initial setup or when explicitly deploying a changed data model. CAP's development deployment may recreate tables and reload seed data. Stop the server and back up the database before redeploying if you need to preserve existing records. Do not run deployment as part of normal application startup.

To reset the local database, stop the server, back up any data you want to keep, remove the database and any remaining SQLite sidecar files, then run `npm run db:deploy` again. This removes locally created templates, uploads and validation results.

## Sample files

Choose the corresponding template, upload a sample and open its data to inspect the validation result.

| Template | Sample | Expected result |
| --- | --- | --- |
| Products | `samples/products-valid.xlsx` | No validation errors under the current rules |
| Employees | `samples/employees-invalid.xlsx` | Validation errors |
| Customers | `samples/customers-invalid.xlsx` | Validation errors |

## Project structure

```text
app/
  excel-service.cds         OData service definition
  webapp/
    controller/             Page coordination and template editor
    service/ExcelApi.js     HTTP and OData access
    util/TemplateDraft.js   Template editing data and validation
    util/ValidationTable.js Paged result rendering and error lookup
    view/                   XML page and dialog
    css/                    Application styling
db/                         CDS data model and initial CSV data
srv/
  excel-service.js          CAP upload handler and database operations
  lib/
    excelParser.js          Workbook reading and row conversion
    datasetValidator.js     Template-based dataset validation
samples/                    Example Excel files
```

The upload handler reads the selected template, parses the first worksheet, validates the rows and stores the upload and its validation errors in the request transaction. The validator operates on plain JavaScript data without accessing CAP or the database.

## Data loading and rendering

Upload lists request metadata only, and the result view requests saved rows without downloading the original Excel binary. Collection requests follow OData continuation links. Validation errors are indexed by row and column once per displayed upload; the result table renders at most 50 rows per page, including their original validation markers. The selected template is retained when refreshing, and the page is busy while a request is running.

## Frontend tests

Run the dependency-free frontend logic tests with:

```sh
node --test test/frontend.test.cjs
```

These tests use lightweight UI5 and HTTP substitutes to verify template drafts, API requests, selection state and paged result rendering. They do not replace browser or CAP integration tests.

## Current limitations

Date and Boolean validation are incomplete. Uploads and parsed rows are still stored as whole files and JSON documents; the browser loads all rows and validation errors for one selected file. Pagination limits rendered controls, not server-side processing or browser memory. Large files and very wide spreadsheets still need explicit resource limits and a row-level storage and paging strategy before production use. This is a local development/demo application, not a production-ready public service.
