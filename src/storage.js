// Safe localStorage helpers. Every read and write is wrapped in try/catch, because
// storage can be missing or blocked (private windows, strict browser settings). When it
// fails the game simply uses its defaults.

export function loadJSON(key, fallback = {}) {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return { ...fallback };
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? { ...fallback, ...parsed } : { ...fallback };
  } catch (e) {
    return { ...fallback };
  }
}

export function saveJSON(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (e) {
    return false;
  }
}

export function getFlag(key) {
  try {
    return window.localStorage.getItem(key) === '1';
  } catch (e) {
    return false;
  }
}

export function setFlag(key, on) {
  try {
    if (on) window.localStorage.setItem(key, '1');
    else window.localStorage.removeItem(key);
  } catch (e) {
    /* ignore: the game works without saving */
  }
}
