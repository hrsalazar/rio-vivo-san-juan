-- Boletín mensual: un número por mes. Lo que el equipo cambió respecto al borrador, y quién lo aprobó (hacen falta dos personas distintas).
-- Los comentarios y el historial del boletín viven en las tablas de siempre, con draft_id "boletin:<id>".
CREATE TABLE boletin (
  id TEXT PRIMARY KEY,
  campos TEXT,
  envio TEXT,
  publicado TEXT,
  actualizado_en TEXT
);
CREATE TABLE boletin_aprobaciones (
  id TEXT NOT NULL,
  email TEXT NOT NULL,
  nombre TEXT NOT NULL,
  fecha TEXT NOT NULL,
  PRIMARY KEY (id, email)
);
