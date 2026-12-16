import { InputError } from './InputError.js';
import { limits } from './validationLimits.js';

function checkSize(size) {
    if (size > limits.fileBytes) throw new InputError('Excel files must not exceed 5 MiB.', 413);
}

export async function readUploadBuffer(content) {
    let buffer;
    if (Buffer.isBuffer(content) || content instanceof Uint8Array) {
        checkSize(content.byteLength);
        buffer = Buffer.isBuffer(content) ? content : Buffer.from(content);
    } else if (typeof content === 'string') {
        if (content.length > Math.ceil(limits.fileBytes / 3) * 4) checkSize(limits.fileBytes + 1);
        // Reject malformed base64 instead of letting Buffer silently discard characters.
        if (content.length % 4 !== 0 || /[^A-Za-z0-9+/=]/.test(content) || /=[^=]|={3,}/.test(content)) {
            throw new InputError('Invalid base64 file content.');
        }
        buffer = Buffer.from(content, 'base64');
    } else if (content && typeof content[Symbol.asyncIterator] === 'function') {
        const chunks = [];
        let size = 0;
        for await (const chunk of content) {
            const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
            size += bytes.length;
            checkSize(size);
            chunks.push(bytes);
        }
        buffer = Buffer.concat(chunks, size);
    } else {
        throw new InputError('Unsupported file content.');
    }
    checkSize(buffer.length);
    if (!buffer.length) throw new InputError('Uploaded file is empty.');
    if (buffer.length < 4 || buffer.readUInt32LE(0) !== 0x04034b50) {
        throw new InputError('The uploaded file is not an XLSX workbook.');
    }
    return buffer;
}
