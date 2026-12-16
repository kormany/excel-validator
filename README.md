# Excel Validator

A template-based Excel validation web application built with SAP CAP and SAPUI5. Originally developed for a university SAP Programming course.

## Features

- Create, edit and delete validation templates with configurable column definitions.
- Upload `.xlsx` files and validate their first worksheet against a selected template.
- Validate required values, numbers, dates, Booleans and regular expressions.
- Detect missing and unexpected columns, and reject malformed or duplicate headers.
- View uploaded data with cell-level errors and column-level issues highlighted.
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
  excel-service.js          CAP request handlers and database operations
  lib/
    excelParser.js          First-sheet parsing and bounded row iteration
    datasetValidator.js     Typed cell and column validation
    templateValidator.js    Template rules and compiled regex patterns
    uploadBuffer.js         Bounded binary/base64 input handling
    uploadProcessor.js      Worker scheduling and deadlines
    validationWorker.js     Isolated parsing and validation
    validationLimits.js     Backend resource limits
    InputError.js           Expected input failures
samples/                    Example Excel files
test/                       Backend, workbook and frontend tests
scripts/check-cap.js        Optional local API smoke test
```

The upload handler reads the selected template and delegates parsing and validation to a worker thread. It then stores the original file, display rows and validation errors in the request transaction. The validator operates on plain JavaScript data without accessing CAP or the database. Template edits are submitted with their fields through `Templates`; direct writes to `TemplateFields` are rejected to keep template validation centralized.

## Data loading and rendering

Upload lists request metadata only, and the result view requests saved rows without downloading the original Excel binary. Collection requests follow OData continuation links. Validation errors are indexed by row and column once per displayed upload; the result table renders at most 50 rows per page, including their original validation markers. The selected template is retained when refreshing, and the page is busy while a request is running.

## Validation rules

The first worksheet must contain a header row and at least one populated data cell. Headers are trimmed and matched case-insensitively. Blank, overly long and duplicate headers are rejected before the upload is saved. Every template field is expected to have a column, including fields whose cell values are optional. Missing and unexpected columns produce one error per column (`rowNumber: 0`); the frontend shows missing headers and highlights unexpected columns. Existing data-row errors remain compatible. Row numbers for cell errors are one-based relative to the data rows after the header, including intermediate blank rows.

| Type | Accepted values |
| --- | --- |
| String | Any non-error cell, using its displayed text |
| Number | Finite Excel numbers or finite decimal/scientific-notation text, not hexadecimal or infinity |
| Date | Native Excel date cells or text in the strict `YYYY-MM-DD` calendar format |
| Boolean | Native Excel Boolean cells or `true`/`false` text (case-insensitive) |

Optional empty cells skip type and pattern checks; required empty cells produce a required-field error. Regular expressions run against the trimmed, formatted display text. A cell may have both a type and a pattern error. Spreadsheet error cells are reported separately. Formulas are not recalculated; validation uses the cached cell values supplied by the workbook.

Template names and field names must be nonempty and at most 100 characters. Field names must be unique regardless of case, and regex patterns must be syntactically valid and at most 500 characters. Validation is performed on the server when saving templates and when processing files, including templates created with older versions.

## Processing limits

| Resource | Limit |
| --- | ---: |
| Uploaded XLSX file | 5 MiB |
| HTTP request body | 8 MB (includes base64 overhead) |
| Data rows per worksheet | 10,000 |
| Columns per worksheet/template | 100 |
| Data cells per worksheet | 250,000 |
| Formatted characters per cell | 4,096 |
| Total formatted cell characters | 2,000,000 |
| Validation errors per upload | 20,000 |
| Concurrent parsing/validation jobs per process | 2 |
| Worker processing deadline | 20 seconds |
| Error insert batch | 500 records |

The limits are independent: exceeding any limit rejects the upload without intentionally truncating the data or error list. The request size and compressed file size are checked separately. Parsing and regex evaluation run in a worker thread with a bounded V8 old-generation heap and a deadline to avoid blocking the main server thread; if both processing slots are occupied, new jobs receive HTTP 503. These are local resource controls, not a complete defense against malicious compressed files or untrusted public traffic.

The parser reads only the first worksheet and iterates its rows instead of building a second full worksheet matrix. Template patterns and header lookups are prepared once per file. Column-level errors are stored only once, and cell errors are inserted in batches within the upload transaction. The browser continues to render results in pages of 50 rows.

## Tests

With dependencies installed, run all automated unit and workbook tests:

```sh
npm test
```

The tests cover validation rules, template checks, resource limits, worker timeouts, real SheetJS workbook parsing and frontend rendering/API logic. To run the dependency-free subset only:

```sh
node --test test/backend.test.js test/frontend.test.cjs
```

For an additional integration smoke test, start the application in one terminal and run the following in a second terminal:

```sh
node scripts/check-cap.js
```

The smoke test checks the actual CAP API, including template creation and updates, rejected malformed uploads, valid and invalid uploads and saved validation results. It creates a uniquely named temporary template and removes its test data afterwards. Run it against a local development database; if the server stops during the test, temporary records may require manual cleanup. The browser-based workflow should also be checked using the sample files.

## Current limitations

Existing stored validation results are not recalculated automatically. Reupload a file to apply the new rules. The database schema is unchanged, and an existing database does not need to be redeployed for this update.

Uploads and parsed rows are stored as whole files and JSON documents; the browser loads all rows and validation errors for one selected file. Pagination limits rendered controls, not browser memory or database query results for row content. The resource limits and worker deadline provide bounded application-level processing but are not a guarantee of a particular throughput or complete protection against decompression bombs, native allocations, or concurrent HTTP request memory. Server-side row storage and pagination, request rate limiting, authentication, and a production database should be considered before exposing the application publicly. This is a local development/demo application, not a production-ready public service.
