
const helpers = new Map();
let next = 1;
export function horizon_helper_start(module, name, setup, files, root, prefixes, except, program) {
    const id = next++;
    // The page's held resources under these folders, copied: the helper reads
    // them once, and drops them. In one buffer: thousands of small ones took
    // the page's thread a tenth of a second to hand over.
    const all = files.map(([path, bytes]) => [path, bytes, bytes.length]);
    for (const [path, { bytes, size }] of globalThis.horizonHeld ?? []) {
        if (prefixes.some((p) => path.startsWith(p)) && !except.some((p) => path.startsWith(p))) {
            // A saved file goes by its whole path, a resource by the one in its folder.
            all.push([path.startsWith("/") ? path : `${root}/${path}`, bytes, size]);
        }
    }
    const held = new Uint8Array(all.reduce((sum, [, bytes]) => sum + bytes.length, 0));
    let at = 0;
    const index = all.map(([path, bytes, size]) => {
        held.set(bytes, at);
        at += bytes.length;
        return [path, bytes.length, size];
    });
    const inbox = [];
    const worker = new Worker(globalThis.horizonHelperScript, { name });
    worker.onmessage = ({ data }) => {
        // Files the program wrote: the page's to keep (main.js).
        if (data.saved) return globalThis.horizonProgramSaved?.(data.saved);
        // What it asks of its sockets, which the page has (net.rs).
        if (data.socket) return globalThis.horizonProgramSocket(worker, data);
        if (Array.isArray(data)) inbox.push(...data);
        else inbox.push(data);
        globalThis.horizonFiberWake?.();
    };
    worker.onerror = (e) => inbox.push({ failed: String(e.message ?? e) });
    helpers.set(id, { worker, inbox });
    worker.postMessage({ module, name, setup, held, index, program, glue: globalThis.horizonHelperGlue,
        helper: globalThis.horizonHelperText },
        [setup.buffer, held.buffer]);
    return id;
}
export function horizon_helper_send(id, jobs) {
    // A copy outside the module's memory, which can't be moved.
    const copy = jobs.slice();
    helpers.get(id).worker.postMessage(copy, [copy.buffer]);
}
export function horizon_helper_take(id) {
    return helpers.get(id).inbox.shift();
}
export function horizon_helper_stop(id) {
    const { worker } = helpers.get(id);
    worker.terminate();
    globalThis.horizonProgramSocketsEnd?.(worker);
    helpers.delete(id);
}
export function horizon_helper_can_start() {
    return !!globalThis.horizonHelperScript;
}
export function horizon_program_post(bytes) {
    const copy = bytes.slice();
    self.postMessage([copy], [copy.buffer]);
}
export function horizon_program_save() {
    globalThis.horizonProgramSave?.();
}
