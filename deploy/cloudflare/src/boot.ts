/** Minimal LibreChat boot payloads so `client/dist` starts with no 404/401 console noise. */

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  username: string;
  avatar: string;
  role: 'USER';
  provider: 'local';
  emailVerified: true;
  plugins: string[];
  twoFactorEnabled: false;
  createdAt: string;
  updatedAt: string;
}

export function publicUser(row: {
  id: string;
  email: string;
  name: string;
  created_at: string;
}): PublicUser {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    username: '',
    avatar: '',
    role: 'USER',
    provider: 'local',
    emailVerified: true,
    plugins: [],
    twoFactorEnabled: false,
    createdAt: row.created_at,
    updatedAt: row.created_at,
  };
}

export function startupConfig(origin: string): Record<string, unknown> {
  return {
    appTitle: 'Sổ Điều Hành',
    socialLogins: [],
    discordLoginEnabled: false,
    facebookLoginEnabled: false,
    githubLoginEnabled: false,
    googleLoginEnabled: false,
    appleLoginEnabled: false,
    openidLoginEnabled: false,
    samlLoginEnabled: false,
    passkeyLoginEnabled: false,
    serverDomain: origin,
    emailLoginEnabled: false,
    registrationEnabled: false,
    socialLoginEnabled: false,
    emailEnabled: false,
    passwordResetEnabled: false,
    twoFactorAuthenticationRequired: false,
    showBirthdayIcon: false,
    helpAndFaqURL: '/',
    sharedLinksEnabled: false,
    publicSharedLinksEnabled: false,
    openidReuseTokens: false,
    ragEnabled: false,
    allowAccountDeletion: false,
    allowEmailChange: false,
    maxPasskeysPerUser: 0,
    checkBalance: false,
    interface: {
      endpointsMenu: false,
      modelSelect: false,
      parameters: false,
      sidePanel: true,
      presets: false,
      prompts: false,
      bookmarks: false,
      multiConvo: false,
      agents: false,
      temporaryChat: false,
      runCode: false,
      webSearch: false,
      fileSearch: false,
      fileCitations: false,
    },
  };
}
