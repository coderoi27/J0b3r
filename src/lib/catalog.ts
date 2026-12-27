export interface ServiceCategoryPreview {
  slug: string;
  name: string;
  description: string;
  icon: "home" | "cpu" | "sparkles";
  specialties: string[];
}

export const SERVICE_CATEGORIES: ServiceCategoryPreview[] = [
  {
    slug: "hogar-e-instalaciones",
    name: "Hogar e instalaciones",
    description: "Reparaciones, mantenimiento y construcción con Jobers verificados.",
    icon: "home",
    specialties: [
      "Plomería / Fontanería",
      "Electricidad",
      "Refrigeración y clima",
      "Albañilería",
      "Carpintería",
      "Herrería",
      "Aluminería y vidriería",
      "Pintura y acabados",
      "Todólogo / Mantenimiento general",
    ],
  },
  {
    slug: "tecnologia-y-electronica",
    name: "Tecnología y electrónica",
    description: "Soporte técnico, reparación de equipos y desarrollo digital.",
    icon: "cpu",
    specialties: [
      "Reparación de computadoras",
      "Reparación de electrónicos",
      "Programación y soporte digital",
    ],
  },
  {
    slug: "servicios-personales-y-eventos",
    name: "Servicios personales y eventos",
    description: "Limpieza, cocina, belleza, fotografía y confección a la medida.",
    icon: "sparkles",
    specialties: [
      "Cocina y banquetes",
      "Personal de limpieza",
      "Maquillaje",
      "Fotografía",
      "Modistería y sastrería",
    ],
  },
];

export const REPUTATION_BADGES = [
  {
    code: "TRUST",
    name: "Confianza",
    description: "Identidad verificada y alto promedio en calificaciones recientes.",
    color: "#b88412",
    softBg: "#fcf4db",
  },
  {
    code: "FAIR_PRICE",
    name: "Precio Justo",
    description: "Propuestas claras, transparentes y sin quejas de sobreprecio.",
    color: "#287565",
    softBg: "#e3f0ec",
  },
  {
    code: "PROFESSIONAL",
    name: "Trato Profesional",
    description: "Comunicación respetuosa, claridad y cero incidentes.",
    color: "#3a6280",
    softBg: "#e7f0f6",
  },
  {
    code: "SPEED",
    name: "Rapidez",
    description: "Respuesta oportuna y puntualidad verificada al llegar con PIN.",
    color: "#c4622d",
    softBg: "#fbece3",
  },
] as const;
