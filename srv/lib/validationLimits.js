export const limits = Object.freeze({
    fileBytes: 5 * 1024 * 1024,
    rows: 10_000,
    columns: 100,
    cells: 250_000,
    cellCharacters: 4_096,
    textCharacters: 2_000_000,
    errors: 20_000,
    concurrentUploads: 2,
    processingMilliseconds: 20_000,
    insertBatchSize: 500
});
