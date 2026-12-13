import { NextRequest, NextResponse } from 'next/server'
import { serverDb } from '@/lib/db-server'

// Cadastro público (/cadastro). Antes o browser fazia duas chamadas soltas:
// supabase.auth.signUp() e depois um INSERT em `perfis`. Quando o segundo passo
// falhava — tipicamente o índice uniq_perfis_aluno_id, com o aluno já
// reivindicado por outro cadastro — a conta do primeiro passo já existia e
// ficava órfã: autenticava normalmente, mas sem linha em `perfis` não tinha
// papel/status/vertical e não conseguia acessar nada, nem refazer o cadastro
// (o e-mail já constava em Auth). Aqui os dois passos rodam no servidor e a
// conta é removida se o perfil não entrar.
//
// Não é transação de banco — Auth e PostgREST são serviços distintos. É uma
// compensação: se o INSERT falha, desfazemos a conta recém-criada.

const SUPA_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!

export const dynamic = 'force-dynamic'

// Espelha a regra do trigger `perfis_guard` (SECURITY_HARDENING_PERFIS_PENAS):
// auto-cadastro nunca entra com papel privilegiado. `coordenador` e `direcao`
// são recusados pelo banco, então também não são ofertados no formulário nem
// aceitos aqui — antes 'direcao' aparecia no <select> e o cadastro quebrava
// sempre, depois da conta já ter sido criada.
const PAPEIS = ['aluno', 'mentor', 'professor']
const VERTICAIS = ['ITA', 'Medicina']

function headers(extra: Record<string, string> = {}) {
  return {
    apikey: SERVICE_KEY,
    Authorization: `Bearer ${SERVICE_KEY}`,
    'Content-Type': 'application/json',
    ...extra,
  }
}

function erro(mensagem: string, status = 400) {
  return NextResponse.json({ error: mensagem }, { status })
}

async function removerConta(id: string) {
  try {
    const resp = await fetch(`${SUPA_URL}/auth/v1/admin/users/${id}`, {
      method: 'DELETE',
      headers: headers(),
    })
    if (!resp.ok) {
      // Órfã de novo: a conta existe em Auth sem perfil. Registra para permitir
      // a limpeza manual, já que não há como o usuário resolver sozinho.
      console.error('[cadastro] rollback falhou, conta órfã em Auth:', id, await resp.text())
    }
  } catch (e) {
    console.error('[cadastro] rollback falhou, conta órfã em Auth:', id, e)
  }
}

export async function POST(req: NextRequest) {
  let body: any
  try {
    body = await req.json()
  } catch {
    return erro('Requisição inválida.')
  }

  const nome = String(body?.nome ?? '').trim()
  const email = String(body?.email ?? '').trim().toLowerCase()
  const senha = String(body?.senha ?? '')
  const papel = String(body?.papel ?? '')
  const vertical = String(body?.vertical ?? '')
  const mentorNome = body?.mentor_nome ? String(body.mentor_nome).trim() : null
  const alunoId = body?.aluno_id ? String(body.aluno_id).trim() : null

  // As mesmas regras do formulário, revalidadas aqui: a checagem no browser é
  // conveniência, não garantia.
  if (!nome || !email || !senha) return erro('Preencha todos os campos.')
  if (senha.length < 6) return erro('Senha deve ter pelo menos 6 caracteres.')
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return erro('E-mail inválido.')
  if (!PAPEIS.includes(papel)) return erro('Papel inválido.')
  if (!VERTICAIS.includes(vertical)) return erro('Programa inválido.')
  if (papel === 'professor' && vertical !== 'ITA') return erro('Professor só existe no programa ITA.')
  if (papel === 'mentor' && !mentorNome) return erro('Selecione seu nome na lista.')
  if (papel === 'aluno' && vertical === 'ITA' && !alunoId) return erro('Selecione seu nome na lista.')

  // 1. Conta em Auth. email_confirm: true mantém o comportamento atual do
  // projeto, que já não exige confirmação por e-mail no signUp.
  let contaId: string
  try {
    const resp = await fetch(`${SUPA_URL}/auth/v1/admin/users`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ email, password: senha, email_confirm: true }),
    })
    const data = await resp.json()
    if (!resp.ok || !data?.id) {
      const txt = JSON.stringify(data)
      if (/already.*registered|already exists|duplicate/i.test(txt)) {
        return erro('Já existe uma conta com este e-mail. Use "Esqueci minha senha" para entrar, ou fale com a coordenação.')
      }
      console.error('[cadastro] falha ao criar conta:', txt)
      return erro('Não foi possível criar a conta. Tente novamente.', 500)
    }
    contaId = data.id
  } catch (e) {
    console.error('[cadastro] falha ao criar conta:', e)
    return erro('Não foi possível criar a conta. Tente novamente.', 500)
  }

  // 2. Perfil. Se não entrar, a conta do passo 1 não pode sobreviver.
  const { error: perfilErr } = await serverDb.insert('perfis', [{
    id: contaId,
    email,
    nome,
    papel,
    status: 'pendente',
    vertical,
    mentor_nome: papel === 'mentor' ? mentorNome : null,
    aluno_id: papel === 'aluno' && vertical === 'ITA' ? alunoId : null,
  }])

  if (perfilErr) {
    await removerConta(contaId)
    const msg = /uniq_perfis_aluno_id|duplicate key/i.test(perfilErr)
      ? 'Este aluno já possui um cadastro vinculado. Fale com a coordenação.'
      : 'Não foi possível concluir o cadastro. Tente novamente.'
    if (!/uniq_perfis_aluno_id|duplicate key/i.test(perfilErr)) {
      console.error('[cadastro] falha ao criar perfil:', perfilErr)
    }
    return erro(msg)
  }

  return NextResponse.json({ ok: true })
}
