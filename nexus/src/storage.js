// localStorage wrapper that degrades gracefully when storage is unavailable (sandboxed frames, privacy modes).
const mem = new Map();
export const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return mem.has(k) ? mem.get(k) : null; } },
  set(k, v) { try { localStorage.setItem(k, v); return true; } catch { mem.set(k, String(v)); return false; } },
  remove(k) { try { localStorage.removeItem(k); } catch { mem.delete(k); } },
};
