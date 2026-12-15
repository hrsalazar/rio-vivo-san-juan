-- Personas con acceso. El correo viene del inicio de sesión de Cloudflare Access.
-- roles: lista JSON con "lectura", "revision", "especialista", "coordinacion".
CREATE TABLE personas (
  email TEXT PRIMARY KEY,
  nombre TEXT NOT NULL,
  roles TEXT NOT NULL,
  activo INTEGER NOT NULL DEFAULT 1,
  creado_en TEXT NOT NULL,
  creado_por TEXT,
  quitado_en TEXT
);

-- Los borradores tal como los dejó la estrategia (antes indice.bin).
CREATE TABLE borradores (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL,
  kind TEXT NOT NULL,
  n INTEGER NOT NULL,
  publish_at TEXT,
  pillar TEXT,
  goal TEXT,
  caption TEXT,
  alt TEXT,
  notes TEXT,
  collaborators TEXT,
  guion TEXT,
  propuesta INTEGER NOT NULL DEFAULT 0,
  titulo TEXT,
  voz TEXT,
  episodio TEXT
);

-- Lo que decidió o cambió el equipo. NULL = sin cambio respecto al borrador.
CREATE TABLE decisiones (
  draft_id TEXT PRIMARY KEY,
  estado TEXT,
  caption TEXT,
  publish_at TEXT,
  collaborators TEXT,
  alt TEXT,
  verificado_por TEXT,
  verificado_en TEXT,
  actualizado_en TEXT
);

CREATE TABLE comentarios (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  draft_id TEXT NOT NULL,
  email TEXT,
  nombre TEXT NOT NULL,
  texto TEXT NOT NULL,
  fecha TEXT NOT NULL
);
CREATE INDEX comentarios_draft ON comentarios(draft_id);

-- Quién hizo qué y cuándo. draft_id vacío = algo que no es de un borrador (personas, votos).
CREATE TABLE historial (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  draft_id TEXT,
  accion TEXT NOT NULL,
  email TEXT,
  nombre TEXT,
  fecha TEXT NOT NULL,
  detalle TEXT
);
CREATE INDEX historial_draft ON historial(draft_id);

-- Un voto por persona y encuesta ("voz", "serie"). Los votos heredados de la página
-- anterior tienen email "heredado:<nombre en minúsculas>" hasta que esa persona se invita.
CREATE TABLE votos (
  encuesta TEXT NOT NULL,
  email TEXT NOT NULL,
  nombre TEXT NOT NULL,
  eleccion TEXT NOT NULL,
  comentario TEXT,
  fecha TEXT NOT NULL,
  PRIMARY KEY (encuesta, email)
);

CREATE TABLE cache (
  clave TEXT PRIMARY KEY,
  valor TEXT NOT NULL,
  expira INTEGER NOT NULL
);
