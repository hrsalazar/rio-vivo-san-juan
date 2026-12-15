// Roles y permisos. Una persona puede tener varios roles; sus permisos se suman.
// "coordinacion" NO incluye "especialista": quien revisa los datos debe ser otra mirada.
export const ROLES = ["lectura", "revision", "especialista", "coordinacion"];
export const ROL_NOMBRE = { lectura: "Lectura", revision: "Revisión", especialista: "Especialista", coordinacion: "Coordinación" };

const PERMISOS_DE = {
  lectura: ["ver"],
  revision: ["ver", "comentar", "editar_texto", "votar"],
  especialista: ["ver", "comentar", "verificar_datos"],
  coordinacion: ["ver", "comentar", "editar_texto", "votar", "programar", "personas"],
};

export function permisosDe(roles) {
  const s = new Set();
  for (const r of roles || []) for (const p of PERMISOS_DE[r] || []) s.add(p);
  return [...s];
}

export function rolesValidos(roles) {
  return Array.isArray(roles) && roles.length > 0 && roles.every((r) => ROLES.includes(r)) && new Set(roles).size === roles.length;
}
