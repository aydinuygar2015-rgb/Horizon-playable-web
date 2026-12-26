// Horizon web - Bedrock tarzı dokunmatik overlay.
// Oyun menülerini DEĞİŞTİRMEZ: sadece canvas üzerine şeffaf bir katman çizer ve
// dokunmaları mevcut klavye/fare olaylarına çevirir (winit/wasm yüzeyinde
// klavye + fare zaten destekleniyor, oyun bunları kendi içinde işliyor).
// Masaüstünde (fare algılanırsa) kendini kapatır; mobilde/touch cihazda açılır.
(() => {
    const $ = (s, r = document) => r.querySelector(s);
    const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    if (!isTouch) return;

    const canvas = () => document.querySelector('canvas');
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

    let fire = false, jump = false, sneak = false;
    function fireKey(code) {
        const c = canvas(); if (!c) return;
        const common = { code, key: code.replace(/^Key/, '').toLowerCase(), bubbles: true, cancelable: true, composed: true };
        c.dispatchEvent(new KeyboardEvent('keydown', common));
        c.focus?.();
    }
    function releaseKey(code) {
        const c = canvas(); if (!c) return;
        const common = { code, key: code.replace(/^Key/, '').toLowerCase(), bubbles: true, cancelable: true, composed: true };
        c.dispatchEvent(new KeyboardEvent('keyup', common));
    }
    function fireMouse(x, y, button = 0, type = 'mousedown') {
        const c = canvas(); if (!c) return;
        const r = c.getBoundingClientRect();
        c.dispatchEvent(new MouseEvent(type, {
            clientX: r.left + r.width * x, clientY: r.top + r.height * y,
            bubbles: true, cancelable: true, button, buttons: type === 'mousedown' ? (1 << button) : 0,
        }));
        c.focus?.();
    }

    async function waitCanvas() {
        for (let i = 0; i < 600; i++) { const c = canvas(); if (c) return c; await sleep(500); }
        return null;
    }

    function buildUI() {
        const root = document.createElement('div');
        root.id = 'hz-touch';
        root.innerHTML = `
        <style>
          #hz-touch{position:fixed;inset:0;z-index:999;pointer-events:none;touch-action:none;
            font-family:system-ui,sans-serif;-webkit-user-select:none;user-select:none}
          .hz-btn{position:absolute;width:64px;height:64px;border-radius:50%;
            background:rgba(20,20,20,.45);border:2px solid rgba(255,255,255,.55);
            color:#fff;display:flex;align-items:center;justify-content:center;
            font-size:22px;font-weight:700;pointer-events:auto;touch-action:none;
            backdrop-filter:blur(2px)}
          .hz-btn:active,.hz-btn.on{background:rgba(255,255,255,.35)}
          .hz-stick{position:absolute;width:120px;height:120px;border-radius:50%;
            background:rgba(20,20,20,.35);border:2px solid rgba(255,255,255,.5);
            pointer-events:auto;touch-action:none}
          .hz-knob{position:absolute;left:34px;top:34px;width:52px;height:52px;border-radius:50%;
            background:rgba(255,255,255,.65)}
          #hz-look{position:absolute;right:0;top:0;width:55%;height:100%;pointer-events:auto;touch-action:none}
          #hz-cross{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);
            color:rgba(255,255,255,.85);font-size:28px;pointer-events:none;text-shadow:0 0 3px #000}
          #hz-hint{position:absolute;left:50%;bottom:8px;transform:translateX(-50%);
            color:#fff;background:rgba(0,0,0,.5);padding:6px 12px;border-radius:20px;font-size:13px;pointer-events:none}
          #hz-toggle{position:absolute;top:8px;right:8px;width:44px;height:44px;font-size:18px}
        </style>
        <div id="hz-look"></div>
        <div id="hz-cross">＋</div>
        <div class="hz-stick" id="hz-stick" style="left:18px;bottom:90px"><div class="hz-knob" id="hz-knob"></div></div>
        <div class="hz-btn" id="hz-jump" style="right:24px;bottom:150px">▲</div>
        <div class="hz-btn" id="hz-attack" style="right:102px;bottom:96px">⛏</div>
        <div class="hz-btn" id="hz-use" style="right:24px;bottom:66px">✋</div>
        <div class="hz-btn" id="hz-sneak" style="right:102px;bottom:170px">▼</div>
        <div class="hz-btn" id="hz-inv" style="left:18px;top:60px">🎒</div>
        <div class="hz-btn" id="hz-toggle">⌨</div>
        <div id="hz-hint">Sol: hareket • Sağ: bak • ⛏ kır • ✋ kullan • ▲ zıpla</div>`;
        document.body.appendChild(root);

        const ptr = (el) => {
            const map = new Map();
            el.addEventListener('pointerdown', (e) => { map.set(e.pointerId, e); el.setPointerCapture?.(e.pointerId); }, { passive: false });
            el.addEventListener('pointerup', (e) => map.delete(e.pointerId));
            el.addEventListener('pointercancel', (e) => map.delete(e.pointerId));
            return map;
        };

        // --- Sol analog stick: WASD (dead-zone + 8 yön) ---
        const stick = $('#hz-stick', root), knob = $('#hz-knob', root);
        const held = new Set();
        const press = (code, on) => { if (on && !held.has(code)) { held.add(code); fireKey(code); } if (!on && held.has(code)) { held.delete(code); releaseKey(code); } };
        function stickUpdate(dx, dy) {
            const mag = Math.hypot(dx, dy), R = 34;
            const cx = dx === 0 && dy === 0 ? 34 : 34 + (dx / (mag || 1)) * Math.min(mag, R);
            const cy = dy === 0 && dy === 0 ? 34 : 34 + (dy / (mag || 1)) * Math.min(mag, R);
            knob.style.left = cx + 'px'; knob.style.top = cy + 'px';
            press('KeyW', dy < -14); press('KeyS', dy > 14);
            press('KeyA', dx < -14); press('KeyD', dx > 14);
        }
        let stickId = null, stickCx = 0, stickCy = 0;
        stick.addEventListener('pointerdown', (e) => { stickId = e.pointerId; const r = stick.getBoundingClientRect(); stickCx = r.left + r.width / 2; stickCy = r.top + r.height / 2; stick.setPointerCapture?.(e.pointerId); e.preventDefault(); });
        stick.addEventListener('pointermove', (e) => { if (e.pointerId === stickId) stickUpdate(e.clientX - stickCx, e.clientY - stickCy); });
        const stickEnd = (e) => { if (e.pointerId === stickId) { stickId = null; stickUpdate(0, 0); } };
        stick.addEventListener('pointerup', stickEnd); stick.addEventListener('pointercancel', stickEnd);

        // --- Sağ yarı: bak (fare hareketi) ---
        const look = $('#hz-look', root);
        let lookId = null, lx = 0, ly = 0, lookMoved = 0;
        look.addEventListener('pointerdown', (e) => { lookId = e.pointerId; lx = e.clientX; ly = e.clientY; lookMoved = 0; look.setPointerCapture?.(e.pointerId); });
        look.addEventListener('pointermove', (e) => {
            if (e.pointerId !== lookId) return;
            const dx = e.clientX - lx, dy = e.clientY - ly; lx = e.clientX; ly = e.clientY;
            lookMoved += Math.abs(dx) + Math.abs(dy);
            const c = canvas(); if (!c) return;
            const r = c.getBoundingClientRect();
            const mx = r.left + r.width / 2 + dx * 8, my = r.top + r.height / 2 + dy * 8;
            c.dispatchEvent(new MouseEvent('mousemove', { clientX: mx, clientY: my, movementX: dx * 8, movementY: dy * 8, bubbles: true }));
        });
        look.addEventListener('pointerup', (e) => {
            if (e.pointerId !== lookId) return; lookId = null;
            if (lookMoved < 12) fireMouse(0.5, 0.5, 0, 'mousedown'); // dokun = tıklama
        });

        // --- Aksiyon tuşları ---
        const btn = (id, down, up) => {
            const el = $(id, root);
            el.addEventListener('pointerdown', (e) => { e.preventDefault(); down(); el.classList.add('on'); });
            const end = () => { up?.(); el.classList.remove('on'); };
            el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end); el.addEventListener('pointerleave', end);
        };
        btn('#hz-jump', () => { if (!jump) { jump = true; fireKey('Space'); } }, () => { jump = false; releaseKey('Space'); });
        btn('#hz-sneak', () => { if (!sneak) { sneak = true; fireKey('ShiftLeft'); } }, () => { sneak = false; releaseKey('ShiftLeft'); });
        btn('#hz-attack', () => { fireMouse(0.5, 0.5, 0, 'mousedown'); }, () => fireMouse(0.5, 0.5, 0, 'mouseup'));
        btn('#hz-use', () => { fireMouse(0.5, 0.5, 2, 'mousedown'); }, () => fireMouse(0.5, 0.5, 2, 'mouseup'));
        btn('#hz-inv', () => { fireKey('KeyE'); setTimeout(() => releaseKey('KeyE'), 60); });
        $('#hz-toggle', root).addEventListener('pointerdown', (e) => {
            e.preventDefault();
            const hidden = root.dataset.hidden === '1';
            root.dataset.hidden = hidden ? '0' : '1';
            root.querySelectorAll('.hz-btn,.hz-stick,#hz-look').forEach((el) => el.style.opacity = hidden ? '1' : '0');
            root.querySelectorAll('.hz-btn:not(#hz-toggle),.hz-stick,#hz-look').forEach((el) => el.style.pointerEvents = hidden ? 'auto' : 'none');
        });

        // Klavye zaten kullanılıyorsa overlay'i gizle (masaüstü hissi)
        let mouseSeen = false;
        addEventListener('mousemove', () => { if (!mouseSeen) { mouseSeen = true; } }, { once: true });
        setTimeout(() => $('#hz-hint', root)?.remove(), 6000);
    }

    waitCanvas().then((c) => { if (c) buildUI(); });
})();
