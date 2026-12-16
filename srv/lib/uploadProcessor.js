import { Worker } from 'node:worker_threads';
import { InputError } from './InputError.js';
import { readUploadBuffer } from './uploadBuffer.js';
import { limits } from './validationLimits.js';

let activeUploads = 0;

export async function processUpload(content, templateFields) {
    if (activeUploads >= limits.concurrentUploads) {
        throw new InputError('The server is processing other files. Try again shortly.', 503);
    }
    activeUploads++;
    try {
        const buffer = await readUploadBuffer(content);
        const result = await runWorker(new URL('./validationWorker.js', import.meta.url), { buffer, templateFields });
        return { buffer, ...result };
    } finally {
        activeUploads--;
    }
}

export async function runWorker(url, workerData, timeout = limits.processingMilliseconds) {
    const worker = new Worker(url, { workerData, resourceLimits: { maxOldGenerationSizeMb: 128 } });
    let timer;
    try {
        return await new Promise((resolve, reject) => {
            timer = setTimeout(() => reject(new InputError('Workbook processing exceeded the time limit.', 422)), timeout);
            worker.once('message', ({ result, error }) => {
                if (error) reject(new InputError(error.message, error.status));
                else resolve(result);
            });
            worker.once('error', reject);
            worker.once('exit', code => reject(new Error(`Validation worker exited before returning a result (${code}).`)));
        });
    } finally {
        clearTimeout(timer);
        await worker.terminate();
    }
}
