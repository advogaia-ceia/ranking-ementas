-- Schema idempotente: roda a cada start do servidor.

-- Usuário = código aleatório único. O código é a "chave" de acesso:
-- vai no link de convite (/?c=<code>) e fica guardado no navegador.
CREATE TABLE IF NOT EXISTS users (
  id               SERIAL PRIMARY KEY,
  code             TEXT NOT NULL UNIQUE,
  name             TEXT,                          -- informado pelo avaliador (ou pelo admin)
  label            TEXT,                          -- anotação interna do admin
  origin           TEXT NOT NULL DEFAULT 'open' CHECK (origin IN ('open','invite')),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  first_access_at  TIMESTAMPTZ,
  last_seen_at     TIMESTAMPTZ
);

-- Inteiro teor
CREATE TABLE IF NOT EXISTS documents (
  id              SERIAL PRIMARY KEY,
  title           TEXT NOT NULL,
  process_number  TEXT,
  content         TEXT NOT NULL,
  active          BOOLEAN NOT NULL DEFAULT TRUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ementas (
  id           SERIAL PRIMARY KEY,
  document_id  INTEGER NOT NULL REFERENCES documents(id) ON DELETE RESTRICT,
  content      TEXT NOT NULL,
  source       TEXT,                           -- modelo/origem; nunca exibido ao avaliador
  active       BOOLEAN NOT NULL DEFAULT TRUE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ementas_document_idx ON ementas(document_id);

-- kind: 'scale' (1..N), 'choice' (opções), 'text' (texto livre)
-- options: scale => {"min":1,"max":5,"minLabel":"...","maxLabel":"..."}
--          choice => [{"value":"leve","label":"Leve - ..."}]
CREATE TABLE IF NOT EXISTS questions (
  id                     SERIAL PRIMARY KEY,
  text                   TEXT NOT NULL,
  help                   TEXT,
  kind                   TEXT NOT NULL CHECK (kind IN ('scale','choice','text')),
  options                JSONB NOT NULL DEFAULT '{}'::jsonb,
  allow_not_possible     BOOLEAN NOT NULL DEFAULT FALSE,
  required               BOOLEAN NOT NULL DEFAULT TRUE,
  -- obrigatória apenas se a pergunta X tiver um destes valores
  required_if_question_id INTEGER REFERENCES questions(id) ON DELETE SET NULL,
  required_if_values     TEXT[],
  numbered               BOOLEAN NOT NULL DEFAULT TRUE,
  position               INTEGER NOT NULL DEFAULT 0,
  active                 BOOLEAN NOT NULL DEFAULT TRUE,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS evaluations (
  id          SERIAL PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ementa_id   INTEGER NOT NULL REFERENCES ementas(id) ON DELETE RESTRICT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, ementa_id)
);
CREATE INDEX IF NOT EXISTS evaluations_ementa_idx ON evaluations(ementa_id);

-- Ranking do avaliador para as ementas de um documento (1 = melhor).
CREATE TABLE IF NOT EXISTS rankings (
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  document_id  INTEGER NOT NULL REFERENCES documents(id) ON DELETE RESTRICT,
  ementa_id    INTEGER NOT NULL REFERENCES ementas(id) ON DELETE RESTRICT,
  position     SMALLINT NOT NULL CHECK (position >= 1),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, ementa_id)
);
CREATE INDEX IF NOT EXISTS rankings_document_idx ON rankings(document_id);

CREATE TABLE IF NOT EXISTS answers (
  evaluation_id  INTEGER NOT NULL REFERENCES evaluations(id) ON DELETE CASCADE,
  question_id    INTEGER NOT NULL REFERENCES questions(id) ON DELETE RESTRICT,
  scale_value    SMALLINT,
  choice_value   TEXT,
  text_value     TEXT,
  not_possible   BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (evaluation_id, question_id)
);
