/**
 * Links shown in Settings. Fill these in before releasing to the stores;
 * Apple and Google both require a privacy policy link.
 */
export const SUPPORT_EMAIL = 'chompoapp@gmail.com';
/** Chompo's social accounts, shown at the bottom of Settings. https links open the TikTok / Instagram app when it's installed. */
export const TIKTOK_URL = 'https://www.tiktok.com/@chompoapp';
export const INSTAGRAM_URL = 'https://www.instagram.com/chompoapp';
export const PRIVACY_URL = 'https://avivloya.github.io/BiteBoard/privacy.html';
export const TERMS_URL = 'https://avivloya.github.io/BiteBoard/terms.html';
export const REFUND_URL = 'https://avivloya.github.io/BiteBoard/refunds.html';
export const COOKIES_URL = 'https://avivloya.github.io/BiteBoard/cookies.html';
/** Business details, third-party services and the font/image licenses, all on one page. */
export const LEGAL_URL = 'https://avivloya.github.io/BiteBoard/legal.html';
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
