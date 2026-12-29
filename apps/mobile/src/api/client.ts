import { Platform } from 'react-native';
// Seul accès à l'adresse du serveur de développement : `NativeModules
// .SourceCode` rend `{}` en architecture nouvelle. Pris à sa vraie place plutôt
// que par son réexport sous `Libraries/`, qui déclenche un avertissement de
// dépréciation affiché dans l'application. Voir NativeSourceCode.d.ts.
import NativeSourceCode from 'react-native/src/private/specs_DEPRECATED/modules/NativeSourceCode';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ApiError, ApiErrorCode, AuthTokens } from '@paps/shared';

/**
 * Client HTTP de l'app.
 *
 * Il porte trois responsabilités que rien d'autre ne doit dupliquer :
 *   · l'adresse de l'API selon la plateforme (le simulateur iOS et l'émulateur
 *     Android ne joignent pas la machine hôte par la même adresse) ;
 *   · l'ajout du jeton d'accès et son renouvellement silencieux ;
 *   · la conversion des erreurs serveur en `ApiRequestError` typée, pour que
 *     l'interface réagisse sur un code (PAYMENT_REQUIRED → paywall) et non sur
 *     un message français.
 */

const API_PORT = 4800;

/**
 * Adresse de la machine de développement, déduite du bundle.
 *
 * En développement, Metro sert le code depuis le Mac : son adresse est donc
 * déjà connue de l'application, dans `scriptURL`. La réutiliser est la seule
 * façon d'atteindre l'API depuis un **téléphone réel**, où `localhost` désigne
 * le téléphone et non le Mac — et elle évite de coder en dur une adresse IP
 * qui changerait à chaque réseau.
 *
 * Rend `null` sur simulateur et émulateur (Metro y répond sur `localhost`,
 * directement ou par `adb reverse`) comme en production (bundle local) : on
 * retombe alors sur les alias ci-dessous, qui restent justes.
 */
function hoteDeDeveloppement(): string | null {
  try {
    const url = NativeSourceCode.getConstants().scriptURL;
    // `file://` en production, ou quand l'appareil n'a pas joint Metro et a
    // chargé son bundle embarqué : l'adresse ne veut alors rien dire.
    if (!url.startsWith('http')) return null;
    const hote = url.split('://')[1]?.split('/')[0]?.split(':')[0];
    if (!hote || hote === 'localhost' || hote === '127.0.0.1') return null;
    return hote;
  } catch {
    return null;
  }
}

const hoteMetro = hoteDeDeveloppement();

// 10.0.2.2 est l'alias de la machine hôte vu depuis l'émulateur Android.
const HOST = hoteMetro
  ? `http://${hoteMetro}:${API_PORT}`
  : Platform.select({
      ios: `http://localhost:${API_PORT}`,
      android: `http://10.0.2.2:${API_PORT}`,
      default: `http://localhost:${API_PORT}`,
    });

export const API_URL = `${HOST}/api`;

const ONBOARDING_KEY = 'paps.onboardingSeen';
const ACCESS_KEY = 'paps.accessToken';
const REFRESH_KEY = 'paps.refreshToken';

export class ApiRequestError extends Error {
  constructor(
    readonly code: ApiErrorCode,
    message: string,
    readonly status: number,
    readonly fields?: Record<string, string[]>,
  ) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

// ─── Jetons ───────────────────────────────────────────────────────────────────

let accessToken: string | null = null;

/**
 * Le jeton est une variable de module, pas un état React : sans ces abonnés,
 * une connexion réussie ne provoquait aucun rendu et l'application restait
 * affichée déconnectée jusqu'au redémarrage suivant.
 */
const sessionListeners = new Set<() => void>();

export function subscribeSession(listener: () => void): () => void {
  sessionListeners.add(listener);
  return () => {
    sessionListeners.delete(listener);
  };
}

function notifySession(): void {
  for (const listener of sessionListeners) listener();
}

export async function loadStoredSession(): Promise<string | null> {
  accessToken = await AsyncStorage.getItem(ACCESS_KEY);
  notifySession();
  return accessToken;
}

export async function saveSession(tokens: AuthTokens): Promise<void> {
  accessToken = tokens.accessToken;
  await AsyncStorage.multiSet([
    [ACCESS_KEY, tokens.accessToken],
    [REFRESH_KEY, tokens.refreshToken],
  ]);
  notifySession();
}

/**
 * Déconnexion complète.
 *
 * Effacer le jeton localement ne suffit pas : le jeton de rafraîchissement
 * reste valable côté serveur, et resterait exploitable. On le révoque d'abord,
 * puis on efface — et l'effacement a lieu même si l'appel échoue, sans quoi un
 * réseau coupé empêcherait de se déconnecter.
 */
export async function logout(): Promise<void> {
  const refreshToken = await AsyncStorage.getItem(REFRESH_KEY);
  if (refreshToken) {
    await fetch(`${API_URL}/auth/logout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    }).catch(() => undefined);
  }
  await clearSession();
}

export async function clearSession(): Promise<void> {
  accessToken = null;
  await AsyncStorage.multiRemove([ACCESS_KEY, REFRESH_KEY]);
  notifySession();
}

export function getAccessToken(): string | null {
  return accessToken;
}

// ─── Requêtes ─────────────────────────────────────────────────────────────────

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  /** Interdit le renouvellement de jeton (évite une boucle sur /auth/refresh). */
  skipRefresh?: boolean;
}

export async function request<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const { method = 'GET', body, skipRefresh = false } = options;

  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

  // Jeton expiré : on le renouvelle une fois, puis on rejoue la requête.
  if (response.status === 401 && !skipRefresh) {
    const renewed = await tryRefresh();
    if (renewed) return request<T>(path, { ...options, skipRefresh: true });
  }

  if (response.status === 204) return undefined as T;

  const payload: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const error = (payload ?? {}) as Partial<ApiError>;
    throw new ApiRequestError(
      error.code ?? 'INTERNAL',
      error.message ?? "Une erreur s'est produite",
      response.status,
      error.fields,
    );
  }

  return payload as T;
}

async function tryRefresh(): Promise<boolean> {
  const refreshToken = await AsyncStorage.getItem(REFRESH_KEY);
  if (!refreshToken) return false;

  try {
    const response = await fetch(`${API_URL}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
    if (!response.ok) {
      await clearSession();
      return false;
    }
    await saveSession((await response.json()) as AuthTokens);
    return true;
  } catch {
    return false;
  }
}

/** Sérialise des filtres en query string, en omettant ce qui est vide. */
export function toQuery(
  params: Record<string, string | number | boolean | undefined>,
): string {
  const search = Object.entries(params)
    .filter(
      ([, value]) => value !== undefined && value !== '' && value !== false,
    )
    .map(([key, value]) => `${key}=${encodeURIComponent(String(value))}`)
    .join('&');
  return search ? `?${search}` : '';
}


// ─── Première ouverture ───────────────────────────────────────────────────────

/**
 * L'écran de découverte ne se montre qu'une fois.
 *
 * Il vit à côté de la session et non dedans : se déconnecter ne doit pas le
 * faire revenir, on ne réexplique pas l'application à quelqu'un qui la connaît.
 */
export async function hasSeenOnboarding(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(ONBOARDING_KEY)) === '1';
  } catch {
    // Stockage indisponible : mieux vaut montrer l'écran deux fois que jamais.
    return false;
  }
}

export async function markOnboardingSeen(): Promise<void> {
  try {
    await AsyncStorage.setItem(ONBOARDING_KEY, '1');
  } catch {
    // Sans mémoire, l'écran reparaîtra : ce n'est pas une panne.
  }
}
