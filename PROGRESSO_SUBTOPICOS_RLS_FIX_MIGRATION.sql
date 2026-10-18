-- ═══════════════════════════════════════════════════════════════════════════
-- FIX RLS progresso_subtopicos — aluno não conseguia salvar o cronograma
-- Execute no Supabase: Dashboard > SQL Editor (ou `supabase db query --linked -f`)
-- ═══════════════════════════════════════════════════════════════════════════
--
-- Problema (confirmado em produção em 2026-10-18, tabela com 0 linhas):
--   A policy `progresso_subtopicos_self` (RLS_HARDENING_PART2) exige
--   `auth.uid()::text = aluno_id`, mas o app grava `aluno_id = perfis.aluno_id`
--   (código de 8 hex do ITA / alunos.id na Medicina), que nunca é o auth.uid().
--   Resultado: todo INSERT/UPDATE/SELECT de aluno é barrado (403) e a tela
--   /cronograma/[id] engolia o erro — o select mudava e voltava ao recarregar.
--
-- Correção: comparar com auth_aluno_id() (SELECT aluno_id FROM perfis WHERE
-- id = auth.uid()), o mesmo helper já usado em alunos_read, correcoes_read etc.
-- A policy de staff (coordenador/direcao/mentor) fica como está.

DROP POLICY IF EXISTS "progresso_subtopicos_self" ON public.progresso_subtopicos;

CREATE POLICY "progresso_subtopicos_self" ON public.progresso_subtopicos FOR ALL TO authenticated
  USING      (auth_papel() = 'aluno' AND aluno_id = auth_aluno_id())
  WITH CHECK (auth_papel() = 'aluno' AND aluno_id = auth_aluno_id());

-- Conferência:
-- select policyname, cmd, qual, with_check from pg_policies
--  where tablename = 'progresso_subtopicos';
