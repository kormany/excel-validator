import XLSX from 'xlsx';

export async function readSpreadsheet(content) {
    const buffer = await toBuffer(content);
    const workbook = XLSX.read(buffer, { type: 'buffer' });

    if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
        throw new Error('Excel file contains no worksheets.');
    }

    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    if (!sheet) {
        throw new Error('Failed to read Excel worksheet.');
    }

    const matrix = XLSX.utils.sheet_to_json(sheet, {
        header: 1,
        defval: '',
        raw: false
    });

    if (matrix.length === 0) {
        throw new Error('Excel file is empty.');
    }

    const headers = matrix[0].map(header => String(header).trim());
    const rows = matrix.slice(1).map(row => toRowObject(row, headers));

    return { buffer, headers, rows };
}

async function toBuffer(content) {
    if (Buffer.isBuffer(content)) {
        return content;
    }

    if (typeof content === 'string') {
        return Buffer.from(content, 'base64');
    }

    if (content && typeof content[Symbol.asyncIterator] === 'function') {
        const chunks = [];
        for await (const chunk of content) {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        }
        return Buffer.concat(chunks);
    }

    throw new Error('Unsupported file format.');
}

function toRowObject(row, headers) {
    const rowObject = {};

    headers.forEach((header, index) => {
        if (header !== '') {
            rowObject[header] = row[index] !== undefined ? row[index] : '';
        }
    });

    return rowObject;
}
