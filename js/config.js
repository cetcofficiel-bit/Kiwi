// Configuration publique du projet Supabase.
// La clé "anon" est faite pour être visible côté navigateur : la sécurité
// est assurée par les règles RLS (lecture seule sur les tables de contenu).
export const SUPABASE_URL = 'https://fejbzgtljqmgdiivyykq.supabase.co';
export const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZlamJ6Z3RsanFtZ2RpaXZ5eWtxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYyMjE5ODksImV4cCI6MjExMTc5Nzk4OX0.f0Ujwfr78OxxmR4Ujeu4_cbkW5Wys16bSq2SD1k77qM';

export const APP_NAME = 'Kiwi';
export const MAX_PLAYERS = 10;

// Contact affiché dans les mentions légales (droits RGPD, signalements).
// Mets ton adresse e-mail dans CONTACT_EMAIL pour qu'elle remplace le lien GitHub.
export const CONTACT_EMAIL = '';
export const CONTACT_URL = 'https://github.com/cetcofficiel-bit/Kiwi/issues';

// « Où suis-je ? » : clé d'application Mapillary (gratuite) pour avoir des photos du monde entier.
// Crée une application sur https://www.mapillary.com/dashboard/developers et colle ici son
// « Client Token » (il commence par MLY|). Cette clé est faite pour être visible dans le navigateur.
// Sans clé, le jeu utilise Panoramax (sans clé, surtout la France).
export const MAPILLARY_TOKEN = '';
