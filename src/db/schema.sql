-- ============================================================
--  SCHEMA DO SISTEMA ANJO SECRETO
--  Roda de forma idempotente: pode rodar várias vezes sem erro.
--  Tabelas/colunas em português (conforme requisito).
-- ============================================================

-- Atualiza automaticamente a coluna atualizado_em em cada UPDATE.
CREATE OR REPLACE FUNCTION fn_atualizar_timestamp()
RETURNS TRIGGER AS $$
BEGIN
  NEW.atualizado_em = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ---------- USUÁRIOS ----------
-- usuario: login (nome ou apelido) — é por ele que a pessoa entra.
-- email: OPCIONAL (não é usado para login).
-- tipo_usuario: 'ADMINISTRADOR' (gerencia tudo) | 'PARTICIPANTE' (joga)
-- status: 'PENDENTE' (auto-cadastro aguardando aprovação) | 'APROVADO' | 'RECUSADO'
-- senha_provisoria: TRUE força troca de senha no primeiro acesso
CREATE TABLE IF NOT EXISTS usuarios (
  id_usuario        SERIAL PRIMARY KEY,
  nome              VARCHAR(150) NOT NULL,
  usuario           VARCHAR(80),
  email             VARCHAR(180) UNIQUE,
  senha_hash        TEXT NOT NULL,
  tipo_usuario      VARCHAR(30) NOT NULL DEFAULT 'PARTICIPANTE'
                    CHECK (tipo_usuario IN ('ADMINISTRADOR', 'PARTICIPANTE')),
  status            VARCHAR(20) NOT NULL DEFAULT 'APROVADO'
                    CHECK (status IN ('PENDENTE', 'APROVADO', 'RECUSADO')),
  ativo             BOOLEAN NOT NULL DEFAULT TRUE,
  senha_provisoria  BOOLEAN NOT NULL DEFAULT FALSE,
  criado_em         TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Migração idempotente para bancos já existentes
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS usuario VARCHAR(80);
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'APROVADO';
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS foto_perfil TEXT;
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS perfil_completo BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS bio VARCHAR(200);
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS humor VARCHAR(20);
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS humor_data DATE;
-- Nota de texto livre (como as Notes do Instagram): ate 60 caracteres, some 24 h depois
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS nota VARCHAR(60);
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS nota_em TIMESTAMPTZ;
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS data_nascimento DATE;
ALTER TABLE usuarios ALTER COLUMN email DROP NOT NULL;
ALTER TABLE usuarios DROP CONSTRAINT IF EXISTS usuarios_status_check;
ALTER TABLE usuarios ADD CONSTRAINT usuarios_status_check
  CHECK (status IN ('PENDENTE', 'APROVADO', 'RECUSADO'));

-- Login por "usuario" é único e sem diferenciar maiúsc./minúsc.
CREATE UNIQUE INDEX IF NOT EXISTS idx_usuarios_usuario
  ON usuarios (lower(usuario)) WHERE usuario IS NOT NULL;

DROP TRIGGER IF EXISTS trg_usuarios_atualizado_em ON usuarios;
CREATE TRIGGER trg_usuarios_atualizado_em
  BEFORE UPDATE ON usuarios
  FOR EACH ROW EXECUTE FUNCTION fn_atualizar_timestamp();

-- ---------- CAMPANHAS ----------
-- status: RASCUNHO -> EM_ANDAMENTO (após sorteio) -> ENCERRADA
CREATE TABLE IF NOT EXISTS campanhas (
  id_campanha    SERIAL PRIMARY KEY,
  nome           VARCHAR(150) NOT NULL CHECK (length(trim(nome)) > 0),
  descricao      TEXT,
  status         VARCHAR(30) NOT NULL DEFAULT 'RASCUNHO'
                 CHECK (status IN ('RASCUNHO', 'EM_ANDAMENTO', 'ENCERRADA')),
  criado_em      TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em  TIMESTAMPTZ NOT NULL DEFAULT now(),
  encerrado_em   TIMESTAMPTZ
);

DROP TRIGGER IF EXISTS trg_campanhas_atualizado_em ON campanhas;
CREATE TRIGGER trg_campanhas_atualizado_em
  BEFORE UPDATE ON campanhas
  FOR EACH ROW EXECUTE FUNCTION fn_atualizar_timestamp();

-- No máximo UMA campanha EM_ANDAMENTO por vez.
CREATE UNIQUE INDEX IF NOT EXISTS idx_unica_campanha_ativa
  ON campanhas ((status)) WHERE status = 'EM_ANDAMENTO';

-- ---------- PARTICIPANTES DA CAMPANHA ----------
CREATE TABLE IF NOT EXISTS participantes (
  id_participante  SERIAL PRIMARY KEY,
  id_campanha      INTEGER NOT NULL REFERENCES campanhas(id_campanha) ON DELETE CASCADE,
  id_usuario       INTEGER NOT NULL REFERENCES usuarios(id_usuario),
  ativo            BOOLEAN NOT NULL DEFAULT TRUE,
  criado_em        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id_campanha, id_usuario)
);

-- ---------- SORTEIOS (pares anjo -> protegido) ----------
-- id_anjo e id_protegido referenciam PARTICIPANTES (garante no banco que
-- pertencem àquela campanha). Restrições: anjo único, protegido único,
-- e ninguém é anjo de si mesmo.
CREATE TABLE IF NOT EXISTS sorteios (
  id_sorteio     SERIAL PRIMARY KEY,
  id_campanha    INTEGER NOT NULL REFERENCES campanhas(id_campanha) ON DELETE CASCADE,
  id_anjo        INTEGER NOT NULL REFERENCES participantes(id_participante) ON DELETE CASCADE,
  id_protegido   INTEGER NOT NULL REFERENCES participantes(id_participante) ON DELETE CASCADE,
  criado_em      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id_campanha, id_anjo),
  UNIQUE (id_campanha, id_protegido),
  CHECK (id_anjo <> id_protegido)
);
-- Quando o anjo viu a roleta que revela o protegido (vale em qualquer aparelho; ao refazer o sorteio
-- os pares são regravados e a roleta aparece de novo com o par novo)
ALTER TABLE sorteios ADD COLUMN IF NOT EXISTS roleta_vista_em TIMESTAMPTZ;

-- ---------- PREFERÊNCIAS DO USUÁRIO ----------
-- Uma linha por usuário (preferências globais, não por campanha).
CREATE TABLE IF NOT EXISTS preferencias_usuario (
  id_preferencia          SERIAL PRIMARY KEY,
  id_usuario              INTEGER NOT NULL UNIQUE REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  lanche_favorito         VARCHAR(150),
  bebida_favorita         VARCHAR(150),
  chocolate_favorito      VARCHAR(150),
  hobbies                 TEXT,
  restricoes_alimentares  TEXT,
  coisas_que_gosta        TEXT,
  coisas_que_nao_gosta    TEXT,
  observacoes             TEXT,
  criado_em               TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em           TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_preferencias_atualizado_em ON preferencias_usuario;
CREATE TRIGGER trg_preferencias_atualizado_em
  BEFORE UPDATE ON preferencias_usuario
  FOR EACH ROW EXECUTE FUNCTION fn_atualizar_timestamp();

-- ---------- FOTOS DAS PREFERÊNCIAS (galeria que o anjo vê) ----------
CREATE TABLE IF NOT EXISTS preferencias_fotos (
  id_foto     SERIAL PRIMARY KEY,
  id_usuario  INTEGER NOT NULL REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  caminho     TEXT NOT NULL,
  legenda     VARCHAR(120),
  criado_em   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_pref_fotos_usuario ON preferencias_fotos(id_usuario);

-- ---------- PREFERÊNCIAS POR TEMA (ex.: Mês das Crianças) ----------
-- Uma linha por usuário e tema; os campos ficam em JSONB (definidos em config/temas.js).
CREATE TABLE IF NOT EXISTS preferencias_tema (
  id_usuario     INTEGER NOT NULL REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  tema           VARCHAR(40) NOT NULL,
  dados          JSONB NOT NULL DEFAULT '{}'::jsonb,
  criado_em      TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (id_usuario, tema)
);

DROP TRIGGER IF EXISTS trg_preferencias_tema_atualizado_em ON preferencias_tema;
CREATE TRIGGER trg_preferencias_tema_atualizado_em
  BEFORE UPDATE ON preferencias_tema
  FOR EACH ROW EXECUTE FUNCTION fn_atualizar_timestamp();

-- ---------- MENSAGENS ANÔNIMAS ----------
-- tipo_mensagem: ANJO_PARA_PROTEGIDO | PROTEGIDO_PARA_ANJO
-- arquivada: TRUE quando o sorteio é refeito (deixam de ser exibidas)
CREATE TABLE IF NOT EXISTS mensagens_anonimas (
  id_mensagem        SERIAL PRIMARY KEY,
  id_campanha        INTEGER NOT NULL REFERENCES campanhas(id_campanha) ON DELETE CASCADE,
  id_usuario_origem  INTEGER NOT NULL REFERENCES usuarios(id_usuario),
  id_usuario_destino INTEGER NOT NULL REFERENCES usuarios(id_usuario),
  tipo_mensagem      VARCHAR(40) NOT NULL
                     CHECK (tipo_mensagem IN ('ANJO_PARA_PROTEGIDO', 'PROTEGIDO_PARA_ANJO')),
  mensagem           TEXT NOT NULL CHECK (length(trim(mensagem)) > 0),
  lida               BOOLEAN NOT NULL DEFAULT FALSE,
  arquivada          BOOLEAN NOT NULL DEFAULT FALSE,
  editado_em         TIMESTAMPTZ,
  criado_em          TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE mensagens_anonimas ADD COLUMN IF NOT EXISTS editado_em TIMESTAMPTZ;
ALTER TABLE mensagens_anonimas ADD COLUMN IF NOT EXISTS imagem TEXT;
ALTER TABLE mensagens_anonimas ADD COLUMN IF NOT EXISTS audio TEXT;
ALTER TABLE mensagens_anonimas ADD COLUMN IF NOT EXISTS video TEXT;
ALTER TABLE mensagens_anonimas ADD COLUMN IF NOT EXISTS apagada_em TIMESTAMPTZ;
ALTER TABLE mensagens_anonimas ALTER COLUMN mensagem DROP NOT NULL;
ALTER TABLE mensagens_anonimas DROP CONSTRAINT IF EXISTS mensagens_anonimas_mensagem_check;
ALTER TABLE mensagens_anonimas DROP CONSTRAINT IF EXISTS ma_conteudo;
ALTER TABLE mensagens_anonimas ADD CONSTRAINT ma_conteudo CHECK (apagada_em IS NOT NULL OR mensagem IS NOT NULL OR imagem IS NOT NULL OR audio IS NOT NULL OR video IS NOT NULL);
-- Responder com citação (estilo WhatsApp): id da mensagem citada, da MESMA thread
ALTER TABLE mensagens_anonimas ADD COLUMN IF NOT EXISTS respondendo_a INTEGER;

-- ---------- MENSAGENS DIRETAS (Direct do escritório — chat normal, com nome) ----------
-- Conversa 1:1 entre quaisquer usuários aprovados (fora do canal anônimo anjo/protegido).
CREATE TABLE IF NOT EXISTS mensagens_diretas (
  id_mensagem      SERIAL PRIMARY KEY,
  id_remetente     INTEGER NOT NULL REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  id_destinatario  INTEGER NOT NULL REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  texto            TEXT NOT NULL CHECK (length(trim(texto)) > 0),
  lida             BOOLEAN NOT NULL DEFAULT FALSE,
  editado_em       TIMESTAMPTZ,
  criado_em        TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (id_remetente <> id_destinatario)
);
CREATE INDEX IF NOT EXISTS idx_dm_par
  ON mensagens_diretas (LEAST(id_remetente, id_destinatario), GREATEST(id_remetente, id_destinatario), criado_em);
CREATE INDEX IF NOT EXISTS idx_dm_nao_lidas
  ON mensagens_diretas (id_destinatario) WHERE lida = FALSE;
ALTER TABLE mensagens_diretas ADD COLUMN IF NOT EXISTS imagem TEXT;
ALTER TABLE mensagens_diretas ADD COLUMN IF NOT EXISTS audio TEXT;
ALTER TABLE mensagens_diretas ADD COLUMN IF NOT EXISTS video TEXT;
ALTER TABLE mensagens_diretas ADD COLUMN IF NOT EXISTS apagada_em TIMESTAMPTZ;
ALTER TABLE mensagens_diretas ALTER COLUMN texto DROP NOT NULL;
ALTER TABLE mensagens_diretas DROP CONSTRAINT IF EXISTS mensagens_diretas_texto_check;
ALTER TABLE mensagens_diretas DROP CONSTRAINT IF EXISTS md_conteudo;
ALTER TABLE mensagens_diretas ADD CONSTRAINT md_conteudo CHECK (apagada_em IS NOT NULL OR texto IS NOT NULL OR imagem IS NOT NULL OR audio IS NOT NULL OR video IS NOT NULL);
-- Cartão de story na DM (responder/encaminhar story, estilo Instagram): guarda a
-- referência para abrir o story enquanto estiver no ar (a mídia copiada fica na msg)
ALTER TABLE mensagens_diretas ADD COLUMN IF NOT EXISTS respondendo_a INTEGER; -- responder com citação
ALTER TABLE mensagens_diretas ADD COLUMN IF NOT EXISTS story_ref INTEGER;
ALTER TABLE mensagens_diretas ADD COLUMN IF NOT EXISTS story_autor INTEGER REFERENCES usuarios(id_usuario) ON DELETE SET NULL;
ALTER TABLE mensagens_diretas ADD COLUMN IF NOT EXISTS story_tipo VARCHAR(12);

-- Tema da conversa no Direct (como no Instagram): um por PAR de usuários, vale para os dois.
CREATE TABLE IF NOT EXISTS dm_temas (
  usuario_a      INTEGER NOT NULL REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  usuario_b      INTEGER NOT NULL REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  tema           VARCHAR(30) NOT NULL DEFAULT 'padrao',
  definido_por   INTEGER REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  atualizado_em  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (usuario_a, usuario_b),
  CHECK (usuario_a < usuario_b)
);

-- ---------- NOTIFICAÇÕES ----------
-- tipo: MENSAGEM | MENSAGEM_ANJO | MENSAGEM_PROTEGIDO | CURTIDA | COMENTARIO | ANIVERSARIO
-- id_ator: quem gerou (NULL quando anônimo, ex.: mensagem do anjo).
CREATE TABLE IF NOT EXISTS notificacoes (
  id_notificacao SERIAL PRIMARY KEY,
  id_usuario     INTEGER NOT NULL REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  tipo           VARCHAR(30) NOT NULL,
  id_ator        INTEGER REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  link           VARCHAR(200),
  ref            INTEGER,
  lida           BOOLEAN NOT NULL DEFAULT FALSE,
  criado_em      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_notif_usuario ON notificacoes(id_usuario, criado_em DESC);
CREATE INDEX IF NOT EXISTS idx_notif_nao_lidas ON notificacoes(id_usuario) WHERE lida = FALSE;
-- Notificações ricas: prévia do conteúdo (trecho da mensagem/comentário) e miniatura (post)
ALTER TABLE notificacoes ADD COLUMN IF NOT EXISTS detalhe TEXT;
ALTER TABLE notificacoes ADD COLUMN IF NOT EXISTS imagem  TEXT;
ALTER TABLE notificacoes ADD COLUMN IF NOT EXISTS lida_em TIMESTAMPTZ;

-- Preferências de notificação por usuário (som, vibração, banner, push, tipos silenciados).
-- Guardadas como JSON: chaves ausentes assumem o padrão (tudo ligado).
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS notif_prefs JSONB NOT NULL DEFAULT '{}'::jsonb;
-- Tutorial "passo a passo" do app: quando a pessoa terminou (ou pulou). NULL = ainda não viu.
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS tutorial_visto_em TIMESTAMPTZ;
-- Setor da pessoa no escritório (ADM, PET, JUD, FIN, RECEP, PARC, COPA — catálogo em src/config/setores.js).
-- O admin define; na campanha de arrecadação cada setor vira uma equipe. NULL = sem setor.
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS setor VARCHAR(8);

-- ---------- PUSH (Web Push: avisos no celular/desktop mesmo com o app fechado) ----------
-- Cada navegador/aparelho que ativou as notificações vira uma inscrição.
-- Só funciona sob HTTPS (exigência dos navegadores); no HTTP fica inativo sem quebrar nada.
CREATE TABLE IF NOT EXISTS push_inscricoes (
  id_inscricao SERIAL PRIMARY KEY,
  id_usuario   INTEGER NOT NULL REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  endpoint     TEXT NOT NULL UNIQUE,
  p256dh       TEXT NOT NULL,
  auth         TEXT NOT NULL,
  agente       TEXT,
  criado_em    TIMESTAMPTZ NOT NULL DEFAULT now(),
  usado_em     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_push_usuario ON push_inscricoes(id_usuario);

-- ---------- ENQUETES (post do mural com opções para votar, como no WhatsApp) ----------
-- O texto do post é a pergunta; as opções ficam aqui. enquete_multipla: pode marcar várias.
ALTER TABLE posts ADD COLUMN IF NOT EXISTS enquete_multipla BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE posts ADD COLUMN IF NOT EXISTS enquete_pergunta VARCHAR(200); -- a pergunta da enquete (o texto do post vira legenda opcional)
-- (a restrição posts_conteudo passa a aceitar post SÓ com enquete — ver o fim do arquivo,
--  depois do bloco de posts que a recria)
CREATE TABLE IF NOT EXISTS enquete_opcoes (
  id_opcao  SERIAL PRIMARY KEY,
  id_post   INTEGER NOT NULL REFERENCES posts(id_post) ON DELETE CASCADE,
  texto     VARCHAR(100) NOT NULL,
  ordem     SMALLINT NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_enq_opcoes_post ON enquete_opcoes(id_post);
CREATE TABLE IF NOT EXISTS enquete_votos (
  id_opcao   INTEGER NOT NULL REFERENCES enquete_opcoes(id_opcao) ON DELETE CASCADE,
  id_post    INTEGER NOT NULL REFERENCES posts(id_post) ON DELETE CASCADE,
  id_usuario INTEGER NOT NULL REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  criado_em  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (id_opcao, id_usuario)
);
CREATE INDEX IF NOT EXISTS idx_enq_votos_post ON enquete_votos(id_post, id_usuario);

-- ---------- AVISOS (cards da administração que aparecem na tela de todo mundo) ----------
-- tema: dourado | azul | verde | roxo | vermelho | escuro
CREATE TABLE IF NOT EXISTS avisos (
  id_aviso     SERIAL PRIMARY KEY,
  titulo       VARCHAR(80) NOT NULL,
  mensagem     TEXT NOT NULL,
  emoji        VARCHAR(16) NOT NULL DEFAULT '📢',
  tema         VARCHAR(20) NOT NULL DEFAULT 'dourado',
  link         VARCHAR(300),
  link_texto   VARCHAR(40),
  ativo        BOOLEAN NOT NULL DEFAULT TRUE,
  expira_em    TIMESTAMPTZ,
  criado_por   INTEGER REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  criado_em    TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
DROP TRIGGER IF EXISTS trg_avisos_atualizado ON avisos;
CREATE TRIGGER trg_avisos_atualizado BEFORE UPDATE ON avisos
  FOR EACH ROW EXECUTE FUNCTION fn_atualizar_timestamp();

-- frequencia: uma_vez (some depois do "Entendi"/X) | diario (fechou, volta no dia seguinte até a validade)
ALTER TABLE avisos ADD COLUMN IF NOT EXISTS frequencia VARCHAR(12) NOT NULL DEFAULT 'uma_vez';

-- Quem já viu (clicou "Entendi"/X) cada aviso — no modo "uma_vez" o card não volta;
-- no modo "diario" a data em visto_em decide se volta hoje.
CREATE TABLE IF NOT EXISTS avisos_vistos (
  id_aviso    INTEGER NOT NULL REFERENCES avisos(id_aviso) ON DELETE CASCADE,
  id_usuario  INTEGER NOT NULL REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  visto_em    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (id_aviso, id_usuario)
);

-- Configurações internas geradas pelo próprio app (ex.: par de chaves VAPID do push).
CREATE TABLE IF NOT EXISTS app_config (
  chave     TEXT PRIMARY KEY,
  valor     TEXT NOT NULL,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------- LOGS DO SISTEMA (auditoria) ----------
-- acao: catálogo padronizado (LOGIN_SUCESSO, SORTEIO_INICIADO, ...)
CREATE TABLE IF NOT EXISTS logs_sistema (
  id_log         SERIAL PRIMARY KEY,
  id_usuario     INTEGER REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  acao           VARCHAR(80) NOT NULL,
  descricao      TEXT,
  entidade       VARCHAR(60),
  id_referencia  INTEGER,
  ip             VARCHAR(45),
  criado_em      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------- MURAL (rede social interna) ----------
CREATE TABLE IF NOT EXISTS posts (
  id_post     SERIAL PRIMARY KEY,
  id_usuario  INTEGER NOT NULL REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  texto       TEXT,
  imagem      TEXT,
  criado_em   TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (texto IS NOT NULL OR imagem IS NOT NULL)
);
ALTER TABLE posts ADD COLUMN IF NOT EXISTS video TEXT;
ALTER TABLE posts ADD COLUMN IF NOT EXISTS video_poster TEXT; -- capa (JPEG) gerada pelo ffmpeg
ALTER TABLE posts DROP CONSTRAINT IF EXISTS posts_texto_check;
ALTER TABLE posts DROP CONSTRAINT IF EXISTS posts_check;
ALTER TABLE posts DROP CONSTRAINT IF EXISTS posts_conteudo;
-- (a restrição posts_conteudo é recriada no fim do arquivo, já com enquete_pergunta —
--  recriá-la aqui sem essa coluna falhava assim que existia um post só com enquete)
-- Colaborador do post (post em dupla, como no Instagram: "fulano e beltrano")
ALTER TABLE posts ADD COLUMN IF NOT EXISTS id_colaborador INTEGER REFERENCES usuarios(id_usuario) ON DELETE SET NULL;
-- O dono pode editar o texto da publicação depois de postar (mostra "editado")
ALTER TABLE posts ADD COLUMN IF NOT EXISTS editado_em TIMESTAMPTZ;
-- Post "Presente de Anjo": card premium dourado (a pessoa marca antes de publicar)
ALTER TABLE posts ADD COLUMN IF NOT EXISTS presente_anjo BOOLEAN NOT NULL DEFAULT FALSE;
-- Localização do post (texto livre, como no Instagram: "Setor Bueno, Goiânia")
ALTER TABLE posts ADD COLUMN IF NOT EXISTS local VARCHAR(120);
-- Várias fotos num post (carrossel): posts.imagem continua sendo a primeira (miniaturas, notificações)
CREATE TABLE IF NOT EXISTS post_midias (
  id_midia  SERIAL PRIMARY KEY,
  id_post   INTEGER NOT NULL REFERENCES posts(id_post) ON DELETE CASCADE,
  caminho   TEXT NOT NULL,
  ordem     SMALLINT NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_post_midias_post ON post_midias(id_post, ordem);
-- Reações além do coração (😂 😮 😢 👏 🔥): a curtida guarda qual emoji foi
ALTER TABLE post_curtidas ADD COLUMN IF NOT EXISTS reacao VARCHAR(8) NOT NULL DEFAULT '❤️';
-- Posts salvos (marcador), como no Instagram — só quem salvou vê a lista
CREATE TABLE IF NOT EXISTS post_salvos (
  id_post     INTEGER NOT NULL REFERENCES posts(id_post) ON DELETE CASCADE,
  id_usuario  INTEGER NOT NULL REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  criado_em   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (id_post, id_usuario)
);
-- Vários colaboradores por post ("fulano e +N")
CREATE TABLE IF NOT EXISTS post_colaboradores (
  id_post     INTEGER NOT NULL REFERENCES posts(id_post) ON DELETE CASCADE,
  id_usuario  INTEGER NOT NULL REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  PRIMARY KEY (id_post, id_usuario)
);
CREATE INDEX IF NOT EXISTS idx_posts_criado ON posts(criado_em DESC);
CREATE INDEX IF NOT EXISTS idx_posts_usuario ON posts(id_usuario);

CREATE TABLE IF NOT EXISTS post_curtidas (
  id_post     INTEGER NOT NULL REFERENCES posts(id_post) ON DELETE CASCADE,
  id_usuario  INTEGER NOT NULL REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  criado_em   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (id_post, id_usuario)
);

CREATE TABLE IF NOT EXISTS post_comentarios (
  id_comentario SERIAL PRIMARY KEY,
  id_post       INTEGER NOT NULL REFERENCES posts(id_post) ON DELETE CASCADE,
  id_usuario    INTEGER NOT NULL REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  texto         TEXT NOT NULL,
  criado_em     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_coment_post ON post_comentarios(id_post);
-- Comentário com foto (texto vira opcional quando há imagem; nunca os dois vazios)
ALTER TABLE post_comentarios ADD COLUMN IF NOT EXISTS imagem TEXT;
ALTER TABLE post_comentarios ALTER COLUMN texto DROP NOT NULL;
-- Respostas em fio (como no Instagram): aponta para o comentário raiz (um nível só)
ALTER TABLE post_comentarios ADD COLUMN IF NOT EXISTS responde_a INTEGER REFERENCES post_comentarios(id_comentario) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_coment_responde ON post_comentarios(responde_a);
ALTER TABLE post_comentarios DROP CONSTRAINT IF EXISTS pc_conteudo;
ALTER TABLE post_comentarios ADD CONSTRAINT pc_conteudo CHECK (texto IS NOT NULL OR imagem IS NOT NULL);

-- Reposts (repostar publicação de alguém)
CREATE TABLE IF NOT EXISTS reposts (
  id_repost   SERIAL PRIMARY KEY,
  id_usuario  INTEGER NOT NULL REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  id_post     INTEGER NOT NULL REFERENCES posts(id_post) ON DELETE CASCADE,
  criado_em   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id_usuario, id_post)
);
CREATE INDEX IF NOT EXISTS idx_reposts_usuario ON reposts(id_usuario, criado_em DESC);
CREATE INDEX IF NOT EXISTS idx_reposts_post ON reposts(id_post);

-- ---------- STORIES (estilo Instagram: foto/vídeo que expira em 24 h) ----------
CREATE TABLE IF NOT EXISTS stories (
  id_story    SERIAL PRIMARY KEY,
  id_usuario  INTEGER NOT NULL REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  imagem      VARCHAR(300),
  video       VARCHAR(300),
  criado_em   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_stories_usuario ON stories(id_usuario, criado_em DESC);
-- Menção no story (a pessoa marcada pode repostar, como no Instagram)
ALTER TABLE stories ADD COLUMN IF NOT EXISTS mencao INTEGER REFERENCES usuarios(id_usuario) ON DELETE SET NULL;
-- Sobreposições do editor (texto, figurinhas, menções): em vídeo o visualizador desenha
-- por cima; em foto já vão "queimadas" na imagem e aqui ficam só as áreas de menção clicáveis.
ALTER TABLE stories ADD COLUMN IF NOT EXISTS sobreposicoes JSONB;
-- Menções múltiplas (dá pra marcar mais gente, inclusive depois de postar)
CREATE TABLE IF NOT EXISTS story_mencoes (
  id_story    INTEGER NOT NULL REFERENCES stories(id_story) ON DELETE CASCADE,
  id_usuario  INTEGER NOT NULL REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  PRIMARY KEY (id_story, id_usuario)
);
CREATE INDEX IF NOT EXISTS idx_stories_criado ON stories(criado_em);

-- Curtidas de story (o coração do visualizador, como no Instagram)
CREATE TABLE IF NOT EXISTS story_curtidas (
  id_story    INTEGER NOT NULL REFERENCES stories(id_story) ON DELETE CASCADE,
  id_usuario  INTEGER NOT NULL REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  criado_em   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (id_story, id_usuario)
);

-- Quem já viu cada story (anel dourado vira cinza depois de visto, como no Instagram)
CREATE TABLE IF NOT EXISTS story_vistos (
  id_story    INTEGER NOT NULL REFERENCES stories(id_story) ON DELETE CASCADE,
  id_usuario  INTEGER NOT NULL REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  visto_em    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (id_story, id_usuario)
);

-- ---------- ÍNDICES ----------
CREATE INDEX IF NOT EXISTS idx_usuarios_email        ON usuarios(email);
CREATE INDEX IF NOT EXISTS idx_participantes_campanha ON participantes(id_campanha);
CREATE INDEX IF NOT EXISTS idx_sorteios_campanha      ON sorteios(id_campanha);
CREATE INDEX IF NOT EXISTS idx_sorteios_anjo          ON sorteios(id_anjo);
CREATE INDEX IF NOT EXISTS idx_sorteios_protegido     ON sorteios(id_protegido);
CREATE INDEX IF NOT EXISTS idx_mensagens_destino      ON mensagens_anonimas(id_usuario_destino);
CREATE INDEX IF NOT EXISTS idx_mensagens_campanha     ON mensagens_anonimas(id_campanha);
CREATE INDEX IF NOT EXISTS idx_logs_usuario           ON logs_sistema(id_usuario);
CREATE INDEX IF NOT EXISTS idx_logs_acao              ON logs_sistema(acao);

-- ---------- AJUSTES FINAIS (dependem de blocos acima) ----------
-- Um post pode ser SÓ a enquete (sem legenda, foto ou vídeo). Fica por último porque o
-- bloco de posts recria a restrição sem a coluna enquete_pergunta.
ALTER TABLE posts DROP CONSTRAINT IF EXISTS posts_conteudo;
ALTER TABLE posts ADD CONSTRAINT posts_conteudo CHECK (texto IS NOT NULL OR imagem IS NOT NULL OR video IS NOT NULL OR enquete_pergunta IS NOT NULL);

-- Grupos do Direct do escritório (como grupos do Instagram/WhatsApp)
CREATE TABLE IF NOT EXISTS grupos (
  id_grupo    SERIAL PRIMARY KEY,
  nome        VARCHAR(60) NOT NULL,
  foto        TEXT,
  criado_por  INTEGER REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  criado_em   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS grupo_membros (
  id_grupo    INTEGER NOT NULL REFERENCES grupos(id_grupo) ON DELETE CASCADE,
  id_usuario  INTEGER NOT NULL REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  admin       BOOLEAN NOT NULL DEFAULT FALSE,
  entrou_em   TIMESTAMPTZ NOT NULL DEFAULT now(),
  lida_ate    INTEGER NOT NULL DEFAULT 0, -- id da última mensagem que a pessoa viu
  PRIMARY KEY (id_grupo, id_usuario)
);
CREATE INDEX IF NOT EXISTS idx_grupo_membros_usuario ON grupo_membros (id_usuario);
CREATE TABLE IF NOT EXISTS grupo_mensagens (
  id_mensagem    SERIAL PRIMARY KEY,
  id_grupo       INTEGER NOT NULL REFERENCES grupos(id_grupo) ON DELETE CASCADE,
  id_remetente   INTEGER REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  texto          TEXT,
  imagem         TEXT,
  audio          TEXT,
  video          TEXT,
  sistema        BOOLEAN NOT NULL DEFAULT FALSE, -- "Fulano criou o grupo", "saiu", "adicionou"…
  respondendo_a  INTEGER,
  editado_em     TIMESTAMPTZ,
  apagada_em     TIMESTAMPTZ,
  criado_em      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_grupo_mensagens_grupo ON grupo_mensagens (id_grupo, id_mensagem);

-- Tema da rede escolhido para a campanha (chave do catálogo em config/temas.js)
ALTER TABLE campanhas ADD COLUMN IF NOT EXISTS tema VARCHAR(30);

-- Curtidas em comentários (coração ao lado de cada comentário, como no Instagram)
CREATE TABLE IF NOT EXISTS comentario_curtidas (
  id_comentario INTEGER NOT NULL REFERENCES post_comentarios(id_comentario) ON DELETE CASCADE,
  id_usuario    INTEGER NOT NULL REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  criado_em     TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (id_comentario, id_usuario)
);
CREATE INDEX IF NOT EXISTS idx_coment_curt_coment ON comentario_curtidas(id_comentario);

-- Destaques do perfil (como no Instagram): coleções de stories que não somem em 24 h
CREATE TABLE IF NOT EXISTS destaques (
  id_destaque   SERIAL PRIMARY KEY,
  id_usuario    INTEGER NOT NULL REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  titulo        VARCHAR(30) NOT NULL,
  criado_em     TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_destaques_usuario ON destaques(id_usuario, criado_em);
CREATE TABLE IF NOT EXISTS destaque_stories (
  id_destaque   INTEGER NOT NULL REFERENCES destaques(id_destaque) ON DELETE CASCADE,
  id_story      INTEGER NOT NULL REFERENCES stories(id_story) ON DELETE CASCADE,
  adicionado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (id_destaque, id_story)
);
CREATE INDEX IF NOT EXISTS idx_destaque_stories_story ON destaque_stories(id_story);

-- Ajustes de cada pessoa por conversa do Direct: silenciada (sem notificação) e limpa_em
-- (apagou a conversa só para si: mensagens até essa hora somem para ela)
CREATE TABLE IF NOT EXISTS conversa_ajustes (
  id_usuario  INTEGER NOT NULL REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  canal       CHAR(1) NOT NULL CHECK (canal IN ('u', 'g')),
  id_alvo     INTEGER NOT NULL,
  silenciada  BOOLEAN NOT NULL DEFAULT FALSE,
  limpa_em    TIMESTAMPTZ,
  PRIMARY KEY (id_usuario, canal, id_alvo)
);

-- ---------- CAMPANHA DE ARRECADAÇÃO (cestas básicas, equipes por setor) ----------
-- tipo: ANJO (sorteio individual, a brincadeira de sempre) | ARRECADACAO (o escritório inteiro arrecada
-- alimentos para as cestas; cada setor é uma equipe e cada pessoa registra a foto e os kg do que doou.
-- A conta final, kg por pessoa de cada setor, é feita pessoalmente pela administração)
ALTER TABLE campanhas ADD COLUMN IF NOT EXISTS tipo VARCHAR(20) NOT NULL DEFAULT 'ANJO';
ALTER TABLE campanhas DROP CONSTRAINT IF EXISTS campanhas_tipo_check;
ALTER TABLE campanhas ADD CONSTRAINT campanhas_tipo_check CHECK (tipo IN ('ANJO', 'ARRECADACAO'));
-- Equipes congeladas ao iniciar: quantas pessoas cada setor tinha e o grupo do Direct
CREATE TABLE IF NOT EXISTS campanha_equipes (
  id_campanha  INTEGER NOT NULL REFERENCES campanhas(id_campanha) ON DELETE CASCADE,
  setor        VARCHAR(8) NOT NULL,
  membros      INTEGER NOT NULL CHECK (membros > 0),
  id_grupo     INTEGER REFERENCES grupos(id_grupo) ON DELETE SET NULL,
  PRIMARY KEY (id_campanha, setor)
);
-- Doações registradas pela própria pessoa: foto do que doou e o peso em kg (setor guardado na hora)
CREATE TABLE IF NOT EXISTS campanha_doacoes (
  id_doacao    SERIAL PRIMARY KEY,
  id_campanha  INTEGER NOT NULL REFERENCES campanhas(id_campanha) ON DELETE CASCADE,
  id_usuario   INTEGER REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  setor        VARCHAR(8),
  kg           NUMERIC(7,2) NOT NULL CHECK (kg > 0 AND kg <= 1000),
  foto         TEXT NOT NULL,
  observacao   VARCHAR(160),
  id_mensagem  INTEGER, -- a foto também vai para o grupo da equipe (some de lá se a doação for apagada)
  criado_em    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_campanha_doacoes ON campanha_doacoes (id_campanha, id_doacao DESC);
CREATE INDEX IF NOT EXISTS idx_campanha_doacoes_usuario ON campanha_doacoes (id_campanha, id_usuario);
-- A doação também vira um post no feed, com o card dourado do Presente de Anjo (some junto se a doação for apagada)
ALTER TABLE campanha_doacoes ADD COLUMN IF NOT EXISTS id_post INTEGER;
-- Até quando o pessoal tem para juntar a cesta completa (contagem regressiva no painel e no feed)
ALTER TABLE campanhas ADD COLUMN IF NOT EXISTS prazo DATE;
-- O que a pessoa doou, item por item: [{ "chave": "feijao", "kg": 2 }] (o kg da doação é a soma)
ALTER TABLE campanha_doacoes ADD COLUMN IF NOT EXISTS itens JSONB;
CREATE INDEX IF NOT EXISTS idx_campanha_doacoes_msg ON campanha_doacoes (id_mensagem) WHERE id_mensagem IS NOT NULL;
ALTER TABLE posts ADD COLUMN IF NOT EXISTS doacao_itens JSONB;
ALTER TABLE posts ADD COLUMN IF NOT EXISTS doacao_kg NUMERIC(7,2);
ALTER TABLE posts ADD COLUMN IF NOT EXISTS doacao_setor VARCHAR(8);
-- Grupo de equipe da campanha (criado ao iniciar): fica fixo na área da campanha no Direct e é
-- gerenciado pelo sistema (ninguém sai, renomeia ou tira gente enquanto a campanha está aberta)
ALTER TABLE grupos ADD COLUMN IF NOT EXISTS id_campanha INTEGER REFERENCES campanhas(id_campanha) ON DELETE SET NULL;
ALTER TABLE grupos ADD COLUMN IF NOT EXISTS setor VARCHAR(8);
-- Equipes por sorteio (Equipe A x Equipe B): todo mundo do sistema entra, sem olhar o setor. Preenchido =
-- a campanha usa as equipes sorteadas no lugar dos anjos por setor (chaves 'A' e 'B' nas colunas setor)
ALTER TABLE campanhas ADD COLUMN IF NOT EXISTS equipes_sorteadas_em TIMESTAMPTZ;
-- Quem caiu em cada equipe e a ordem em que o nome aparece na revelação (todo mundo vê a mesma)
CREATE TABLE IF NOT EXISTS campanha_sorteados (
  id_campanha  INTEGER NOT NULL REFERENCES campanhas(id_campanha) ON DELETE CASCADE,
  id_usuario   INTEGER NOT NULL REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  equipe       VARCHAR(8) NOT NULL,
  ordem        INTEGER NOT NULL,
  PRIMARY KEY (id_campanha, id_usuario)
);
CREATE INDEX IF NOT EXISTS idx_campanha_sorteados_ordem ON campanha_sorteados (id_campanha, ordem);

-- ---------- FILIAIS (catálogo em src/config/filiais.js) ----------
-- Cada pessoa é de uma filial; quem já tinha conta fica em Araguaína (a matriz). O post guarda a filial de
-- quem postou NA HORA (vira a "localização" do post e separa a aba da cidade no feed). No sorteio do Anjo
-- Secreto cada filial sorteia entre si (participantes.filial guarda a filial da pessoa no sorteio).
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS filial VARCHAR(20) NOT NULL DEFAULT 'ARAGUAINA';
ALTER TABLE posts ADD COLUMN IF NOT EXISTS filial VARCHAR(20);
UPDATE posts p SET filial = u.filial FROM usuarios u WHERE p.filial IS NULL AND u.id_usuario = p.id_usuario;
CREATE INDEX IF NOT EXISTS idx_posts_filial ON posts (filial, id_post DESC);
ALTER TABLE participantes ADD COLUMN IF NOT EXISTS filial VARCHAR(20);
-- A pessoa confirmou de qual filial é? Quem já tinha conta foi para Araguaína sem escolher: no próximo acesso
-- aparece "De qual filial você é?" uma vez (quem se cadastra já escolhe no cadastro)
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS filial_confirmada BOOLEAN NOT NULL DEFAULT FALSE;
