export type CanonicalDogId = "mia" | "canela" | "toby" | "luna" | "bruno" | "chispa" | "naranjito";

export interface CanonicalDogProfile {
  id: CanonicalDogId;
  name: string;
  sprite: string;
  breed: { en: string; es: string; val: string };
  age: { en: string; es: string; val: string; yrs: number };
  barrio: {
    id: "ciutat" | "carmen" | "turia" | "ruzafa";
    en: string;
    es: string;
    val: string;
  };
  chipId: string;
}

/**
 * Single source of truth for the 7 featured Valencia shelter dogs across Chapters 1–10.
 * Mia wears her bandaged paw in Ch 1–4 (`/game/dog-bandaged.webp`) and heals in Ch 5 (`/game/dog-idle.webp` / `/game/dog-happy.webp`).
 * Canela & Toby arrive via Elena's morning text in Ch 2.
 * Luna arrives in Elena's 40-dog CSV archive in Ch 4.
 * Bruno, Chispa & Naranjito arrive as 3 newly rescued puppies at the Turia Park Fair in Ch 6 (40 -> 43 dogs).
 */
export const CANONICAL_DOGS: Record<CanonicalDogId, CanonicalDogProfile> = {
  mia: {
    id: "mia",
    name: "Mia",
    sprite: "/game/dog-idle.webp",
    breed: { en: "Bichon Maltese", es: "Bichón maltés", val: "Bichon maltés" },
    age: { en: "1 yr", es: "1 año", val: "1 any", yrs: 1 },
    barrio: { id: "ciutat", en: "Ciutat de les Arts", es: "Ciudad de las Artes", val: "Ciutat de les Arts" },
    chipId: "ES-941000028471",
  },
  canela: {
    id: "canela",
    name: "Canela",
    sprite: "/game/dog-canela.webp",
    breed: { en: "Valencian Podenco", es: "Podenco valenciano", val: "Podenc valencià" },
    age: { en: "2 yrs", es: "2 años", val: "2 anys", yrs: 2 },
    barrio: { id: "carmen", en: "El Carmen", es: "El Carmen", val: "El Carme" },
    chipId: "ES-941000034882",
  },
  toby: {
    id: "toby",
    name: "Toby",
    sprite: "/game/dog-toby.webp",
    breed: { en: "Golden Mix", es: "Mestizo Golden", val: "Mestís Golden" },
    age: { en: "3 yrs", es: "3 años", val: "3 anys", yrs: 3 },
    barrio: { id: "turia", en: "Jardín del Turia", es: "Jardín del Turia", val: "Jardí del Túria" },
    chipId: "ES-941000031109",
  },
  luna: {
    id: "luna",
    name: "Luna",
    sprite: "/game/dog-luna.webp",
    breed: { en: "Silver Galgo Mix", es: "Galgo mestizo", val: "Llebrer mestís" },
    age: { en: "3 yrs", es: "3 años", val: "3 anys", yrs: 3 },
    barrio: { id: "ruzafa", en: "Ruzafa", es: "Ruzafa", val: "Russafa" },
    chipId: "ES-941000036415",
  },
  bruno: {
    id: "bruno",
    name: "Bruno",
    sprite: "/game/dog-bruno.webp",
    breed: { en: "Podenco pup", es: "Cachorro podenco", val: "Cadell podenc" },
    age: { en: "4 mo", es: "4 meses", val: "4 mesos", yrs: 1 },
    barrio: { id: "turia", en: "Jardín del Turia", es: "Jardín del Turia", val: "Jardí del Túria" },
    chipId: "ES-941000039104",
  },
  chispa: {
    id: "chispa",
    name: "Chispa",
    sprite: "/game/dog-chispa.webp",
    breed: { en: "Bodeguero mix", es: "Cruce bodeguero", val: "Mestissa bodeguera" },
    age: { en: "5 mo", es: "5 meses", val: "5 mesos", yrs: 1 },
    barrio: { id: "ruzafa", en: "Ruzafa", es: "Ruzafa", val: "Russafa" },
    chipId: "ES-941000039218",
  },
  naranjito: {
    id: "naranjito",
    name: "Naranjito",
    sprite: "/game/dog-naranjito.webp",
    breed: { en: "Golden spaniel", es: "Spaniel dorado", val: "Spaniel daurat" },
    age: { en: "3 mo", es: "3 meses", val: "3 mesos", yrs: 1 },
    barrio: { id: "carmen", en: "El Carmen", es: "El Carmen", val: "El Carme" },
    chipId: "ES-941000039331",
  },
};
