using { cuid, managed } from '@sap/cds/common';

namespace excel.validator;

// Sablonok
entity Templates : cuid, managed {
    name        : String(100) @mandatory;
    description : String(500);
    fields      : Composition of many TemplateFields
                    on fields.template = $self;
    uploads     : Association to many Uploads
                    on uploads.template = $self;
}

// Sablon mezőinek szabályai
entity TemplateFields : cuid {
    template    : Association to Templates @mandatory;
    name        : String(100) @mandatory;
    dataType    : String(20) @mandatory;
    required    : Boolean default false;
    regex       : String(500);
    position    : Integer;
}

// Feltöltött Excel-fájlok
entity Uploads : cuid, managed {
    template    : Association to Templates @mandatory;
    fileName    : String(255) @mandatory;
    mimeType    : String(100);
    content     : LargeBinary;
    rowsJson    : LargeString;
    status      : String(20);
    errors      : Composition of many ValidationErrors
                    on errors.upload = $self;
}

// Validációs hibák
entity ValidationErrors : cuid {
    upload      : Association to Uploads @mandatory;
    rowNumber   : Integer;
    columnName  : String(100);
    cellValue   : LargeString;
    errorType   : String(50);
    message     : String(500);
}