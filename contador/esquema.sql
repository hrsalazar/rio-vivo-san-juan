-- Una fila por día, juego y momento. Nada más.
CREATE TABLE IF NOT EXISTS cuentas (
  dia TEXT NOT NULL,
  juego TEXT NOT NULL,
  momento TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (dia, juego, momento)
);
