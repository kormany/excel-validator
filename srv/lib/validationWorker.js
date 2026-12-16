import { parentPort, workerData } from 'node:worker_threads';
import { readSpreadsheet } from './excelParser.js';
import { validateDataset } from './datasetValidator.js';
import { InputError } from './InputError.js';

try {
    const { headers, rows } = readSpreadsheet(Buffer.from(workerData.buffer));
    parentPort.postMessage({ result: validateDataset(rows, headers, workerData.templateFields) });
} catch (error) {
    if (!(error instanceof InputError)) throw error;
    parentPort.postMessage({ error: { message: error.message, status: error.status } });
}
