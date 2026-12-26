
export function horizon_download(name, bytes) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([bytes.slice()]));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
export function horizon_clipboard_image(png) {
    try {
        const item = new ClipboardItem({ "image/png": new Blob([png.slice()], { type: "image/png" }) });
        navigator.clipboard.write([item]).catch(() => {});
        return true;
    } catch (e) {
        return false;
    }
}
let recorder = null;
let recordState = 0;
let recordError = "";
let recordStart = 0;
export function horizon_recorder_supported() {
    return !!(globalThis.MediaRecorder && HTMLCanvasElement.prototype.captureStream);
}
export function horizon_recorder_state() {
    return recordState;
}
export function horizon_recorder_error() {
    return recordError;
}
export function horizon_recorder_elapsed_ms() {
    return recordState === 2 ? performance.now() - recordStart : 0;
}
export function horizon_recorder_stop() {
    if (recorder && recorder.state !== "inactive") recorder.stop();
}
export function horizon_recorder_start(fps, kbps, gameVolume, mic, micVolume, name) {
    if (recordState !== 0) return;
    recordState = 1;
    recordError = "";
    (async () => {
        const canvas = document.querySelector("canvas");
        const video = canvas.captureStream(fps);
        const tracks = [...video.getVideoTracks()];
        const master = (globalThis.horizonAudioMasters || [])[0];
        let micStream = null;
        if (master) {
            const ctx = master.context;
            const out = ctx.createMediaStreamDestination();
            const game = ctx.createGain();
            game.gain.value = gameVolume;
            master.connect(game);
            game.connect(out);
            if (mic) {
                try {
                    micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
                    const source = ctx.createMediaStreamSource(micStream);
                    const gain = ctx.createGain();
                    gain.gain.value = micVolume;
                    source.connect(gain);
                    gain.connect(out);
                } catch (e) {
                    recordError = "The microphone wasn't allowed: recording without it.";
                }
            }
            tracks.push(...out.stream.getAudioTracks());
        }
        const types = ["video/mp4;codecs=avc1,mp4a", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm"];
        const type = types.find((t) => MediaRecorder.isTypeSupported(t)) || "";
        const chunks = [];
        recorder = new MediaRecorder(new MediaStream(tracks), { mimeType: type, videoBitsPerSecond: kbps * 1000 });
        recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
        recorder.onstop = () => {
            const ext = (recorder.mimeType || type).startsWith("video/mp4") ? ".mp4" : ".webm";
            const a = document.createElement("a");
            a.href = URL.createObjectURL(new Blob(chunks, { type: recorder.mimeType || type }));
            a.download = name + ext;
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 60000);
            if (micStream) micStream.getTracks().forEach((t) => t.stop());
            video.getTracks().forEach((t) => t.stop());
            recorder = null;
            recordState = 0;
        };
        recorder.start(1000);
        recordStart = performance.now();
        recordState = 2;
    })().catch((e) => {
        recordError = "Recording didn't start: " + e;
        recordState = 0;
    });
}
export function horizon_utc_offset_ms() {
    return -new Date().getTimezoneOffset() * 60000;
}
export function horizon_open_url(url) {
    window.open(url, "_blank", "noopener,noreferrer");
}
export function horizon_console(level, message) {
    if (level <= 1) console.error(message);
    else if (level === 2) console.warn(message);
    else console.log(message);
}

let wantLock = false;
let lostLock = false;
let hooked = null;
export function horizon_pointer_lock_lost() {
    const lost = lostLock;
    lostLock = false;
    return lost;
}
function lock(canvas) {
    // Refused outside a click or key press: by a rejected promise, or a throw.
    try {
        const p = canvas.requestPointerLock();
        if (p && p.catch) p.catch(() => {});
    } catch (e) {}
}
// Asked at every mouse motion (hundreds to thousands a second with a fast
// mouse): kept from the lock's events, not looked up each time.
let lockedCanvas = false;
if (typeof document !== "undefined") {
    document.addEventListener("pointerlockchange", () => {
        lockedCanvas = !!document.pointerLockElement &&
            document.pointerLockElement === document.querySelector("canvas");
    });
}
export function horizon_pointer_locked() {
    return lockedCanvas;
}
export function horizon_pointer_lock(want) {
    wantLock = want;
    const canvas = document.querySelector("canvas");
    if (!canvas) return;
    if (hooked === null) {
        // Escape while the pointer is locked only releases the lock: the page
        // never sees the key, so the game hears of it as a lost lock.
        document.addEventListener("pointerlockchange", () => {
            if (wantLock && !document.pointerLockElement) lostLock = true;
        });
    }
    if (hooked !== canvas) {
        hooked = canvas;
        // Browsers refuse the lock asked with Escape (no user gesture), and for
        // a moment after Escape let it go: the game then waits for the next
        // click or key. The click that takes the lock only takes the lock, so
        // it doesn't swing a sword.
        let swallowUp = false;
        window.addEventListener("pointerdown", (e) => {
            if (wantLock && e.target === canvas && document.pointerLockElement !== canvas) {
                lock(canvas);
                swallowUp = true;
                e.stopImmediatePropagation();
            }
        }, true);
        window.addEventListener("pointerup", (e) => {
            if (swallowUp) {
                swallowUp = false;
                e.stopImmediatePropagation();
            }
        }, true);
        window.addEventListener("keydown", (e) => {
            if (wantLock && e.key !== "Escape" && document.pointerLockElement !== canvas) lock(canvas);
        }, true);
    }
    if (want) {
        if (document.pointerLockElement !== canvas) lock(canvas);
    } else if (document.pointerLockElement) {
        document.exitPointerLock();
    }
}

export function horizon_set_fullscreen(want) {
    if (typeof document === "undefined") return;
    try {
        if (want) {
            const el = document.documentElement || document.querySelector("canvas");
            if (el && !document.fullscreenElement && el.requestFullscreen) {
                const p = el.requestFullscreen();
                if (p && p.catch) p.catch(() => {});
            }
        } else if (document.fullscreenElement && document.exitFullscreen) {
            const p = document.exitFullscreen();
            if (p && p.catch) p.catch(() => {});
        }
    } catch (e) {}
}

// Frames without the display's pace, for a game with VSync off. A page has only
// animation frames, which come at the display's rate: those the game asks for
// come from messages instead. They wait for the GPU, two frames ahead at most,
// or its work would pile up and the figures would count frames never drawn.
let uncapped = false;
let queue = null;
if (typeof document !== "undefined") {
    if (globalThis.GPUAdapter) {
        const request = GPUAdapter.prototype.requestDevice;
        GPUAdapter.prototype.requestDevice = async function (...args) {
            const device = await request.apply(this, args);
            queue = device.queue;
            return device;
        };
    }
    const animation = globalThis.requestAnimationFrame.bind(globalThis);
    const cancel = globalThis.cancelAnimationFrame.bind(globalThis);
    const asked = new Map();
    const channel = new MessageChannel();
    let next = 0;
    let posted = false;
    let ahead = 0;
    const post = () => {
        if (posted || ahead >= 2 || !asked.size) return;
        posted = true;
        channel.port2.postMessage(0);
    };
    channel.port1.onmessage = () => {
        posted = false;
        const now = performance.now();
        const frames = [...asked.values()];
        asked.clear();
        if (!frames.length) return;
        if (queue) ahead += 1;
        try {
            for (const frame of frames) frame(now);
        } finally {
            if (queue) {
                const done = () => { ahead -= 1; post(); };
                queue.onSubmittedWorkDone().then(done, done);
            }
            post();
        }
    };
    globalThis.requestAnimationFrame = (frame) => {
        // A hidden page draws nothing.
        if (!uncapped || document.hidden) return animation(frame);
        // Below zero, so never one of the browser's.
        const id = --next;
        asked.set(id, frame);
        post();
        return id;
    };
    globalThis.cancelAnimationFrame = (id) => {
        if (id < 0) asked.delete(id);
        else cancel(id);
    };
}
export function horizon_uncap(on) {
    uncapped = on;
}
// The benchmark's progress (a line of text), then its result (JSON).
export function horizon_bench_said(text, done) {
    if (globalThis.horizonBenchSaid) globalThis.horizonBenchSaid(text, done);
    else console.log(`Horizon: benchmark: ${text}`);
}

let picked = null;
export function horizon_pick_file(kind, accept) {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.onchange = async () => {
        const file = input.files && input.files[0];
        if (file) picked = [kind, new Uint8Array(await file.arrayBuffer()), file.name];
    };
    input.click();
}
export function horizon_function_key_chords() {
    let asked = null;
    try {
        asked = new URLSearchParams(globalThis.location.search).get("fchord");
    } catch (e) {}
    if (asked === "on") return true;
    if (asked === "off") return false;
    const nav = globalThis.navigator || {};
    const platform = (nav.userAgentData && nav.userAgentData.platform) || "";
    return /^chrome ?os$/i.test(platform) || /\bCrOS\b/.test(nav.userAgent || "");
}
export function horizon_take_picked() {
    const p = picked;
    picked = null;
    return p;
}
export function horizon_picked_kind() {
    return picked ? picked[0] : undefined;
}
