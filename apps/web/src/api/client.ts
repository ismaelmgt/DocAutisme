/**
 * Accès à l'API.
 *
 * Le jeton vit dans `localStorage` : le site n'a pas de session serveur, et
 * c'est la même API que les applications mobiles — une seule base, une seule
 * vérité sur les praticiens, les rendez-vous et les droits.
 */
const ACCESS_KEY = 'paps.web.accessToken';
const REFRESH_KEY = 'paps.web.refreshToken';

/** En développement, Vite relaie `/api` vers le serveur local. */
const BASE = '/api';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | undefined,
    message: string,
    readonly fields?: Record<string, string[]>,
  ) {
    super(message);
  }
}

export function storedToken(): string | null {
  try {
    return localStorage.getItem(ACCESS_KEY);
  } catch {
    return null;
  }
}

export function saveSession(tokens: { accessToken: string; refreshToken: string }): void {
  try {
    localStorage.setItem(ACCESS_KEY, tokens.accessToken);
    localStorage.setItem(REFRESH_KEY, tokens.refreshToken);
  } catch {
    // Navigation privée : la session ne survivra pas au rechargement, sans plus.
  }
  notify();
}

export function clearSession(): void {
  try {
    localStorage.removeItem(ACCESS_KEY);
    localStorage.removeItem(REFRESH_KEY);
  } catch {
    // Rien à nettoyer.
  }
  notify();
}

// ─── Réactivité de la session ─────────────────────────────────────────────────

const listeners = new Set<() => void>();

function notify(): void {
  listeners.forEach((fn) => fn());
}

export function subscribeSession(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// ─── Requêtes ─────────────────────────────────────────────────────────────────

interface RequestOptions {
  method?: string;
  body?: unknown;
  /** Requête publique : on n'envoie pas le jeton même s'il existe. */
  anonymous?: boolean;
  /** Interdit le renouvellement, pour ne pas boucler sur /auth/refresh. */
  skipRefresh?: boolean;
}

function storedRefreshToken(): string | null {
  try {
    return localStorage.getItem(REFRESH_KEY);
  } catch {
    return null;
  }
}

/**
 * Renouvellement du jeton d'accès.
 *
 * Le jeton d'accès vit quinze minutes. Sans ce renouvellement, l'utilisateur
 * se retrouve déconnecté au milieu d'une navigation, alors qu'il détient un
 * jeton de rafraîchissement parfaitement valide.
 *
 * Les requêtes concurrentes partagent la même tentative : sans cela, dix
 * appels simultanés déclencheraient dix rotations, et la rotation invalide
 * le jeton précédent.
 */
let pendingRefresh: Promise<boolean> | null = null;

async function refreshSession(): Promise<boolean> {
  if (pendingRefresh) return pendingRefresh;

  pendingRefresh = (async () => {
    const refreshToken = storedRefreshToken();
    if (!refreshToken) return false;

    try {
      const response = await fetch(`${BASE}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
      if (!response.ok) return false;

      const payload = await response.json();
      if (!payload?.accessToken || !payload?.refreshToken) return false;
      saveSession(payload);
      return true;
    } catch {
      // Serveur injoignable : on ne détruit pas la session pour autant.
      return false;
    } finally {
      pendingRefresh = null;
    }
  })();

  return pendingRefresh;
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const token = options.anonymous ? null : storedToken();
  const response = await fetch(`${BASE}${path}`, {
    method: options.method ?? 'GET',
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  if (response.status === 204) return undefined as T;

  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    // Jeton périmé : on le renouvelle et on rejoue une fois. Ce n'est qu'en
    // cas d'échec du renouvellement que la session tombe.
    if (response.status === 401 && !options.skipRefresh && !options.anonymous) {
      if (await refreshSession()) {
        return request<T>(path, { ...options, skipRefresh: true });
      }
      clearSession();
    }
    throw new ApiError(
      response.status,
      payload?.code,
      payload?.message ?? 'Le serveur n’a pas répondu comme attendu.',
      payload?.fields,
    );
  }

  return payload as T;
}

/** Construit une chaîne de requête en ignorant ce qui n'est pas renseigné. */
export function toQuery(params: Record<string, string | number | boolean | undefined>): string {
  const entries = Object.entries(params).filter(
    ([, value]) => value !== undefined && value !== '',
  );
  if (entries.length === 0) return '';
  return `?${entries.map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join('&')}`;
}
