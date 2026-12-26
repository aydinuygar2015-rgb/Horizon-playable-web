
// The files the page (or a helper) holds outside the module's memory: a map
// from paths to { bytes, size }, deflated where `size`, the file's, is another
// than the bytes'.
export function horizon_held_list() {
    const list = [];
    for (const [path, { size }] of globalThis.horizonHeld ?? []) list.push(path, size);
    return list;
}
export function horizon_held_file(path) {
    return globalThis.horizonHeld?.get(path)?.bytes;
}
// A saved file the game changed or removed: what the page held of it is old.
export function horizon_held_drop(path, folder) {
    const held = globalThis.horizonHeld;
    if (!held?.size) return;
    held.delete(path);
    if (folder) for (const key of held.keys()) if (key.startsWith(`${path}/`)) held.delete(key);
}
export function horizon_fetch_sync(url) {
    const xhr = new XMLHttpRequest();
    xhr.open("GET", url, false);
    // Synchronous requests on the main thread can't ask for an ArrayBuffer:
    // read the bytes as a binary string instead.
    xhr.overrideMimeType("text/plain; charset=x-user-defined");
    xhr.send();
    if (xhr.status !== 200 && xhr.status !== 0) return undefined;
    const text = xhr.responseText;
    const bytes = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i) & 0xff;
    return bytes;
}
