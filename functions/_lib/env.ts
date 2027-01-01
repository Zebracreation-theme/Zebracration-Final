export const AUTHORIZED_ADMIN_EMAIL = 'creatixstudio9@gmail.com';
export const ADMIN_SESSION_TTL_HOURS = 12;

export interface CloudflareEnv {
  ADMIN_EMAIL?: string;
  ADMIN_PASSWORD?: string;
  SESSION_SECRET?: string;
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  EASYPOST_API_KEY?: string;
  EASYPOST_WEBHOOK_SECRET?: string;
  APP_URL?: string;
}

export type PagesContext<Params extends Record<string, string> = Record<string, string>> = {
  request: Request;
  env: CloudflareEnv;
  params: Params;
  waitUntil?: (promise: Promise<unknown>) => void;
};

export interface AdminSessionPayload {
  sub: string;
  email: string;
  role: 'admin';
  name: string;
  exp: number;
}
