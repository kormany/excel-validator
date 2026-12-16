using { excel.validator as db } from '../db/schema';

@impl: 'srv/excel-service.js'
service ExcelService {
    entity Templates as projection on db.Templates;
    entity TemplateFields as projection on db.TemplateFields;
    entity Uploads as projection on db.Uploads;
    entity ValidationErrors as projection on db.ValidationErrors;
}