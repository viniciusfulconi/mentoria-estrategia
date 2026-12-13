-- ═══════════════════════════════════════════════════════════════════════════
-- PDF da REDAÇÃO nas provas antigas.
--
-- Motivo: a "8ª Prova antiga ITA - Dissertativa - Linguagens" (07/08/2026) tem
-- redação, mas está cadastrada como múltipla escolha (15 questões de Português)
-- — e o único campo de PDF do aluno hoje (pdf_correcao_url) só aparece na tela
-- quando a prova é discursiva. Ou seja: não havia onde o aluno entregar a
-- redação.
--
-- O que muda:
--   • provas_antigas.tem_redacao  → marca as provas que pedem redação. É flag,
--     não heurística pelo nome: a próxima prova de Linguagens só precisa do
--     checkbox no cadastro (ou do toggle na tela da prova), sem mexer no código.
--   • correcoes_prova.pdf_redacao_url → o PDF em si, separado de
--     pdf_correcao_url (que é a resolução da discursiva). Uma prova pode vir a
--     ter os dois.
--
-- A linha em correcoes_prova pode nascer SÓ com a redação: o aluno entrega a
-- redação sem ter corrigido a prova ainda (confirmed_at fica NULL). Todas as
-- telas de ranking/estatística filtram `confirmed_at is not null`, então essas
-- linhas não entram em média, posição nem no contador "Corrigiram".
--
-- Rodar no Supabase → SQL Editor. Idempotente. Efeito imediato para o RLS;
-- as colunas novas só aparecem na UI depois do deploy do front.
-- ═══════════════════════════════════════════════════════════════════════════

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. COLUNAS
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE public.provas_antigas
  ADD COLUMN IF NOT EXISTS tem_redacao boolean NOT NULL DEFAULT false;

ALTER TABLE public.correcoes_prova
  ADD COLUMN IF NOT EXISTS pdf_redacao_url text;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. MARCA A PROVA QUE JÁ ESTÁ NO AR
--    8ª Prova antiga ITA - Dissertativa - Linguagens (aplicada em 07/08/2026)
-- ─────────────────────────────────────────────────────────────────────────────

UPDATE public.provas_antigas
   SET tem_redacao = true
 WHERE id = '22d4a1a9-fbaf-41ca-88ef-dc71e25ca169';

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. RLS
--
-- O aluno precisa de INSERT (quando entrega a redação antes de corrigir, a
-- linha de correcoes_prova ainda não existe) e de UPDATE (quando já existe, ou
-- quando ele troca o arquivo). A RLS de produção diverge do repo — a policy de
-- escrita "correcoes_write" foi criada direto no banco e pode ser INSERT-only.
-- As policies abaixo são restritas à própria linha do aluno e policies são
-- OR'd, então é seguro criá-las mesmo que já exista uma FOR ALL cobrindo o caso.
-- ─────────────────────────────────────────────────────────────────────────────

DROP POLICY IF EXISTS "correcoes_aluno_update" ON public.correcoes_prova;

CREATE POLICY "correcoes_aluno_update" ON public.correcoes_prova
  FOR UPDATE TO authenticated
  USING      (auth_papel() = 'aluno' AND aluno_id = auth_aluno_id())
  WITH CHECK (auth_papel() = 'aluno' AND aluno_id = auth_aluno_id());

DROP POLICY IF EXISTS "correcoes_aluno_insert" ON public.correcoes_prova;

CREATE POLICY "correcoes_aluno_insert" ON public.correcoes_prova
  FOR INSERT TO authenticated
  WITH CHECK (auth_papel() = 'aluno' AND aluno_id = auth_aluno_id());

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. CONFERÊNCIA (opcional)
-- ─────────────────────────────────────────────────────────────────────────────

-- select id, nome, tem_redacao from provas_antigas order by created_at desc;
--
-- select policyname, cmd, qual, with_check from pg_policies
--  where tablename = 'correcoes_prova' order by policyname;
--
-- Quem já entregou a redação:
-- select c.aluno_id, a.nome, c.pdf_redacao_url, c.confirmed_at
--   from correcoes_prova c
--   left join alunos_dados a on a.id_aluno = c.aluno_id
--  where c.prova_id = '22d4a1a9-fbaf-41ca-88ef-dc71e25ca169'
--    and c.pdf_redacao_url is not null;
