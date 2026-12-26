
// The page's own stack pointer, kept whenever no green thread runs, and the
// green threads' while they wait.
let sp, base, entry;
const saved = new Map();
let running = 0;
// What each green thread is doing, for the console: globalThis.horizonFibers.
const fibers = (globalThis.horizonFibers = new Map());
// How to resume each that waits for something, not only for time.
const waiting = new Map();

// The glue wraps `horizon_fiber_suspend` in a JS function, which can't suspend
// wasm: it is replaced as the module is instantiated. Only on a page that has
// green threads; the others keep the browser's own functions.
function suspending(imports) {
    if (!globalThis.horizonPrivate || typeof WebAssembly.Suspending !== "function") return imports;
    const suspend_ = new WebAssembly.Suspending(suspend);
    for (const space of Object.values(imports ?? {})) {
        for (const name of Object.keys(space)) {
            if (name.startsWith("__wbg_horizon_fiber_suspend_")) space[name] = suspend_;
        }
    }
    return imports;
}
if (globalThis.horizonPrivate) {
    const instantiate = WebAssembly.instantiate;
    WebAssembly.instantiate = (module, imports) => instantiate(module, suspending(imports));
    const instantiateStreaming = WebAssembly.instantiateStreaming;
    if (instantiateStreaming) {
        WebAssembly.instantiateStreaming = (source, imports) => instantiateStreaming(source, suspending(imports));
    }
}

// A task after the browser's own work, without timers' 4 ms floor.
const channel = new MessageChannel();
const queued = [];
channel.port1.onmessage = () => queued.shift()();
function soon(f) {
    queued.push(f);
    channel.port2.postMessage(0);
}

async function suspend(ms, wakes) {
    const id = running;
    const fiber = fibers.get(id);
    fiber.waits += 1;
    fiber.waiting = ms;
    saved.set(id, sp.value);
    sp.value = base;
    running = 0;
    await new Promise((resolve) => {
        if (ms <= 0) return soon(resolve);
        const timer = setTimeout(resolve, ms);
        if (wakes) waiting.set(id, () => { clearTimeout(timer); soon(resolve); });
    });
    waiting.delete(id);
    sp.value = saved.get(id);
    saved.delete(id);
    running = id;
    fiber.waiting = null;
}

export function horizon_fiber_suspend(ms, wakes) {
    throw new Error("this browser can't switch WebAssembly stacks");
}

// Something a green thread may wait for happened: those that wait look again
// now. (A hidden page's timers run once a second at most; events don't wait.)
export function horizon_fiber_wake() {
    for (const [id, resume] of waiting) {
        waiting.delete(id);
        resume();
    }
}
// A helper's message came (helpers.rs).
globalThis.horizonFiberWake = horizon_fiber_wake;

export function horizon_fiber_supported() {
    return typeof WebAssembly.Suspending === "function" && typeof WebAssembly.promising === "function";
}

export function horizon_fiber_start(exports, id, top, name) {
    fibers.set(id, { name, waits: 0, waiting: null });
    sp ??= exports.__stack_pointer;
    entry ??= WebAssembly.promising(exports.horizon_fiber_entry);
    soon(() => {
        // Nothing of the page's runs now: its stack pointer is at rest.
        base = sp.value;
        sp.value = top;
        running = id;
        const ended = (e) => {
            sp.value = base;
            running = 0;
            fibers.delete(id);
            if (e === undefined) return;
            console.error(`Horizon: green thread ${name} failed: ${e?.stack ?? e}`);
            globalThis.horizonProgramFailed?.(`${name}: ${e}`);
        };
        // Its promise settles in a task of its own, when the page's stack is at rest.
        entry(id).then(() => ended(), ended);
        if (running === id) running = 0;
        sp.value = base;
    });
}
