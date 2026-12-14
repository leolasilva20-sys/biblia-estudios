// Endereço público do site. Na Cloudflare, defina VITE_SITE_URL nas variáveis
// de build (ex.: https://bibliaestudios.com.br). Sem ela, usa o endereço do Lovable.
export const SITE_URL = (
  (import.meta.env.VITE_SITE_URL as string | undefined) ?? "https://biblia-estudios.lovable.app"
).replace(/\/+$/, "");
