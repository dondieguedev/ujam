export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let stepUp = null;
export const registerStepUp = (fn) => { stepUp = fn; };

// En développement : VITE_API_URL = http://localhost:3000
// En production    : VITE_API_URL = https://api.ujam.example.org
// La variable est injectée par Vite au moment du build.
const API_BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');

async function request(method, path, body, { headers = {}, retry = true } = {}) {
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  const url = API_BASE + '/api' + path;
  let res;
  try {
    res = await fetch(url, {
      method,
      credentials: 'include',          // envoie les cookies de session cross-origin
      headers: {
        ...(body && !isForm ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
    });
  } catch {
    throw new ApiError(0, 'NETWORK', 'Connexion impossible. Vérifiez votre réseau et réessayez.');
  }

  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('json') ? await res.json().catch(() => ({})) : null;

  if (!res.ok) {
    const e = data?.error ?? {};
    if (res.status === 401 && e.code === 'STEPUP_REQUIRED' && stepUp && retry) {
      await stepUp();
      return request(method, path, body, { headers, retry: false });
    }
    throw new ApiError(res.status, e.code ?? 'ERROR', e.message ?? `Erreur ${res.status}`, e.details);
  }
  return data ?? res;
}

export const api = {
  get:    (p, o)    => request('GET',    p, null,    o),
  post:   (p, b, o) => request('POST',   p, b ?? {}, o),
  put:    (p, b, o) => request('PUT',    p, b ?? {}, o),
  patch:  (p, b, o) => request('PATCH',  p, b ?? {}, o),
  del:    (p, o)    => request('DELETE', p, null,    o),
  upload: (p, fd, o) => request('POST',  p, fd,      o),
};

/** Transforme un chemin d'upload relatif (/uploads-public/...) en URL absolue.
 *  En dev, le proxy Vite gère la redirection - on retourne le chemin tel quel.
 *  En prod, on préfixe avec l'URL du backend. */
export const fileUrl = (path) => {
  if (!path) return null;
  if (path.startsWith('http')) return path;
  return API_BASE + path;
};

export const qs = (o) => {
  const p = new URLSearchParams();
  Object.entries(o).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') p.set(k, v);
  });
  const s = p.toString();
  return s ? '?' + s : '';
};
