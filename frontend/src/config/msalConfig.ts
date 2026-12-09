import type { Configuration, PopupRequest } from '@azure/msal-browser';

const clientId = (import.meta.env.VITE_ENTRA_CLIENT_ID as string | undefined)?.trim() || '';
const tenantId = (import.meta.env.VITE_ENTRA_TENANT_ID as string | undefined)?.trim() || '';

export const isEntraConfigured = Boolean(clientId && tenantId);

export const msalConfig: Configuration = {
  auth: {
    clientId: clientId || '00000000-0000-0000-0000-000000000000',
    authority: tenantId
      ? `https://login.microsoftonline.com/${tenantId}`
      : 'https://login.microsoftonline.com/common',
    redirectUri: window.location.origin,
    postLogoutRedirectUri: window.location.origin,
  },
  cache: {
    cacheLocation: 'sessionStorage',
  },
};

export const loginRequest: PopupRequest = {
  scopes: ['openid', 'profile', 'email'],
  prompt: 'select_account',
};
