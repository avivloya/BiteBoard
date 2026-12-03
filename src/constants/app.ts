/**
 * Links shown in Settings. Fill these in before releasing to the stores;
 * Apple and Google both require a privacy policy link.
 */
export const SUPPORT_EMAIL = 'snapspoonapp@gmail.com';
export const PRIVACY_URL = 'https://avivloya.github.io/BiteBoard/privacy.html';
export const TERMS_URL = 'https://avivloya.github.io/BiteBoard/terms.html';
/** App Store / Google Play page, once the app is live. */
export const SHARE_URL = '';
/** Units a new account starts with (Aviv 2026-12-03: pounds and feet first). kg/cm stays a choice in Settings. */
export const DEFAULT_UNITS: 'metric' | 'imperial' = 'imperial';
/** True when weights should show in lb and heights in ft/in. Use this instead of checking units yourself. */
export const isImperial = (p?: { units?: 'metric' | 'imperial' } | null) => (p?.units ?? DEFAULT_UNITS) === 'imperial';

/** Wrapped (your year in food) is hidden for now (Aviv 2026-12-03). Set to true to bring it back. */
export const SHOW_WRAPPED = false;

/** Web page for deleting an account without the app (Google Play asks for one). */
export const DELETE_URL = 'https://avivloya.github.io/BiteBoard/delete-account.html';
