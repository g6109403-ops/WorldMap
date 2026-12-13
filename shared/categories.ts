import type { CategoryId } from './types.ts';

export interface CategoryDef {
  id: CategoryId;
  label: string;
  short: string;
  /** Couleurs validées (contraste et daltonisme) pour chaque thème */
  color: { dark: string; light: string };
}

export const CATEGORIES: CategoryDef[] = [
  { id: 'voyage', label: 'Voyage', short: 'Voyage', color: { dark: '#338ced', light: '#257de0' } },
  { id: 'fpv', label: 'Spot drone FPV', short: 'FPV', color: { dark: '#e76624', light: '#f47230' } },
  { id: 'paysage', label: 'Paysage / photographie', short: 'Paysage', color: { dark: '#00a888', light: '#00b894' } },
  { id: 'touristique', label: 'Lieu touristique', short: 'Tourisme', color: { dark: '#9887ef', light: '#6a4ce2' } },
  { id: 'autre', label: 'Autre', short: 'Autre', color: { dark: '#e24d8b', light: '#ee7fac' } },
];

export const CATEGORY_IDS = CATEGORIES.map((c) => c.id) as CategoryId[];

export function getCategory(id: CategoryId): CategoryDef {
  return CATEGORIES.find((c) => c.id === id) ?? CATEGORIES[CATEGORIES.length - 1];
}

export const FPV_SPOT_TYPES = [
  'Montagne',
  'Bâtiment / ruine',
  'Forêt',
  'Urbain',
  'Nature / champ',
  'Plan d\'eau / côte',
  'Industriel',
  'Désert',
  'Autre',
];

export const FPV_RISKS = [
  'Lignes électriques',
  'Arbres',
  'Public / promeneurs',
  'Routes / véhicules',
  'Eau',
  'Vent fort',
  'Zone aérienne réglementée',
  'Perte de signal',
  'Animaux',
  'Propriété privée',
];

export const FPV_DIFFICULTY_LABELS = ['', 'Très facile', 'Facile', 'Intermédiaire', 'Difficile', 'Expert'];

export const TRIP_COLORS = ['#338ced', '#e76624', '#00a888', '#9887ef', '#e24d8b', '#d28e05', '#0aac23', '#eb6263'];
