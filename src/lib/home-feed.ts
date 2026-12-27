export interface FeaturedJober {
  id: string;
  name: string;
  initials: string;
  specialty: string;
  colonia: string;
  rating: number;
  completedJobs: number;
  badges: string[];
  isNewVerified?: boolean;
  activeJobs: number;
  maxActiveJobs: number;
  bio: string;
}

export interface SuccessCase {
  id: string;
  title: string;
  specialty: string;
  zone: string;
  summary: string;
  duration: string;
  rating: number;
  joberName: string;
  accentBg: string;
}

export const QUICK_NEEDS = [
  {
    label: "Fuga de agua",
    specialtyMatch: "Plomería",
    title: "Fuga de agua en lavabo o tubería",
  },
  {
    label: "Corto eléctrico",
    specialtyMatch: "Electricidad",
    title: "Revisión de contacto o corto eléctrico",
  },
  {
    label: "Laptop lenta",
    specialtyMatch: "Reparación de computadoras",
    title: "Mantenimiento o reparación de laptop",
  },
  {
    label: "Limpieza",
    specialtyMatch: "Personal de limpieza",
    title: "Limpieza profunda de departamento",
  },
  {
    label: "Carpintería",
    specialtyMatch: "Carpintería",
    title: "Ajuste o reparación de mueble / puerta",
  },
  {
    label: "Clima / Refri",
    specialtyMatch: "Refrigeración",
    title: "Revisión de refrigerador o aire acondicionado",
  },
] as const;

export const DEMO_FEATURED_JOBERS: FeaturedJober[] = [
  {
    id: "jober-demo-1",
    name: "Carlos Hernández",
    initials: "CH",
    specialty: "Plomería / Fontanería",
    colonia: "Roma Norte",
    rating: 4.9,
    completedJobs: 42,
    badges: ["Confianza", "Precio Justo", "Rapidez"],
    activeJobs: 2,
    maxActiveJobs: 3,
    bio: "Especialista en detección de fugas, calentadores y tubería de cobre/PPR.",
  },
  {
    id: "jober-demo-2",
    name: "Sofía Morales",
    initials: "SM",
    specialty: "Electricidad",
    colonia: "Condesa",
    rating: 5.0,
    completedJobs: 28,
    badges: ["Confianza", "Trato Profesional"],
    activeJobs: 3,
    maxActiveJobs: 3,
    bio: "Instalaciones residenciales seguras, centros de carga e iluminación LED.",
  },
  {
    id: "jober-demo-3",
    name: "Diego Ramírez",
    initials: "DR",
    specialty: "Reparación de computadoras",
    colonia: "Del Valle",
    rating: 4.8,
    completedJobs: 31,
    badges: ["Precio Justo", "Rapidez"],
    activeJobs: 1,
    maxActiveJobs: 3,
    bio: "Upgrade a SSD, mantenimiento térmico y recuperación de sistemas.",
  },
];

export const DEMO_NEW_JOBERS: FeaturedJober[] = [
  {
    id: "jober-new-1",
    name: "Ana Valeria Ruiz",
    initials: "AR",
    specialty: "Carpintería",
    colonia: "Narvarte",
    rating: 5.0,
    completedJobs: 2,
    badges: ["Trato Profesional"],
    isNewVerified: true,
    activeJobs: 0,
    maxActiveJobs: 3,
    bio: "Ajuste de puertas, repisas a medida y restauración de muebles de madera.",
  },
  {
    id: "jober-new-2",
    name: "Luis Fernando Soto",
    initials: "LS",
    specialty: "Refrigeración y clima",
    colonia: "Escandón",
    rating: 4.9,
    completedJobs: 1,
    badges: ["Rapidez"],
    isNewVerified: true,
    activeJobs: 0,
    maxActiveJobs: 3,
    bio: "Diagnóstico de refrigeradores, mini-splits y carga de gas refrigerante.",
  },
];

export const DEMO_SUCCESS_CASES: SuccessCase[] = [
  {
    id: "case-1",
    title: "Cambio de llave angular y trampa sin fuga",
    specialty: "Plomería",
    zone: "Roma Norte, CDMX",
    summary: "Se sustituyó válvula dañada y empaques en baño principal con prueba de presión.",
    duration: "1 h 20 min",
    rating: 5.0,
    joberName: "Carlos H.",
    accentBg: "#e3f0ec",
  },
  {
    id: "case-2",
    title: "Tablero eléctrico balanceado y seguro",
    specialty: "Electricidad",
    zone: "Condesa, CDMX",
    summary: "Reemplazo de pastillas termomagnéticas y etiquetado completo de circuitos.",
    duration: "2 h 15 min",
    rating: 5.0,
    joberName: "Sofía M.",
    accentBg: "#e6f1f7",
  },
  {
    id: "case-3",
    title: "Laptop 5× más rápida con SSD + limpieza",
    specialty: "Cómputo",
    zone: "Del Valle, CDMX",
    summary: "Instalación de SSD NVMe, cambio de pasta térmica y respaldo de archivos.",
    duration: "2 h",
    rating: 4.9,
    joberName: "Diego R.",
    accentBg: "#fcf4db",
  },
  {
    id: "case-4",
    title: "Cocina lista para cena de fin de año",
    specialty: "Cocina y banquetes",
    zone: "Juárez, CDMX",
    summary: "Preparación de menú de 3 tiempos para 12 personas y cocina entregada limpia.",
    duration: "4 h",
    rating: 5.0,
    joberName: "Mariana G.",
    accentBg: "#fbece3",
  },
];

export const SEASONAL_SUGGESTIONS = [
  {
    title: "Cocina y banquetes",
    subtitle: "Reuniones de fin de año sin estrés",
    match: "Cocina",
  },
  {
    title: "Fotografía",
    subtitle: "Captura eventos y retratos familiares",
    match: "Fotografía",
  },
  {
    title: "Limpieza profunda",
    subtitle: "Deja tu espacio listo antes o después del evento",
    match: "Personal de limpieza",
  },
] as const;
