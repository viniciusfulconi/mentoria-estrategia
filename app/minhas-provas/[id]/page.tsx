'use client'
import { useEffect, useState } from 'react'
import { dbQuery, dbInsert, dbUpdate, supabase } from '@/lib/supabase'
import { resolverTopicos, questoesFracas } from '@/lib/provas'
import { useAuth } from '@/contexts/AuthContext'
import { useRouter, useParams } from 'next/navigation'
import Nav from '@/components/Nav'

const OPCOES_FASE1 = [
  { value: 'acertou',   label: 'Acertei',                  cor: '#16A34A', bg: '#DCFCE7' },
  { value: 'chute',     label: 'Acertei no chute',          cor: '#D97706', bg: '#FEF3C7' },
  { value: 'besteira',  label: 'Errei por besteira',        cor: '#EA580C', bg: '#FFEDD5' },
  { value: 'nao_sabia', label: 'Errei pois não sabia',      cor: '#DC2626', bg: '#FEE2E2' },
  { value: 'tempo',     label: 'Não tentei pelo tempo',     cor: '#6B7280', bg: '#F3F4F6' },
]

type Fase1Respostas = Record<string, string>
type Fase2Notas = Record<string, number>

// Limite de tamanho do PDF (limite global do Storage do Supabase = 50 MB).
const MAX_PDF_MB = 50
const MAX_PDF_BYTES = MAX_PDF_MB * 1024 * 1024

export default function MinhaProva() {
  const { perfil } = useAuth()
  const router = useRouter()
  const params = useParams()
  const provaAlunoId = params?.id as string

  const [provaAluno, setProvaAluno] = useState<any>(null)
  const [prova, setProva] = useState<any>(null)
  const [questoes, setQuestoes] = useState<any[]>([])
  const [correcao, setCorrecao] = useState<any>(null)
  const [comentario, setComentario] = useState<any>(null)
  const [loading, setLoading] = useState(true)

  // Formulários de correção
  const [respostasFase1, setRespostasFase1] = useState<Fase1Respostas>({})
  const [notasFase2, setNotasFase2] = useState<Fase2Notas>({})
  const [pdfCorrecao, setPdfCorrecao] = useState<File | null>(null)
  const [corrigindo, setCorrigindo] = useState(false)
  const [saving, setSaving] = useState(false)
  const [uploadProgress, setUploadProgress] = useState('')
  const [erro, setErro] = useState('')

  // Edição do PDF depois de a prova já ter sido corrigida (quem esqueceu de anexar)
  const [editandoPdf, setEditandoPdf] = useState(false)
  const [pdfEdit, setPdfEdit] = useState<File | null>(null)
  const [savingPdf, setSavingPdf] = useState(false)
  const [erroPdf, setErroPdf] = useState('')

  // Redação — só em provas marcadas com tem_redacao. Independe da correção: o
  // aluno entrega a redação mesmo sem ter corrigido a prova ainda.
  const [enviandoRedacao, setEnviandoRedacao] = useState(false)
  const [pdfRedacao, setPdfRedacao] = useState<File | null>(null)
  const [savingRedacao, setSavingRedacao] = useState(false)
  const [erroRedacao, setErroRedacao] = useState('')

  // Resultados
  const [rankingInfo, setRankingInfo] = useState<{ pos: number; total: number } | null>(null)
  const [rankingLoaded, setRankingLoaded] = useState(false)
  const [topicosDB, setTopicosDB] = useState<any[]>([])

  const targetId = perfil?.papel === 'aluno' ? perfil.aluno_id! : ''

  useEffect(() => { if (provaAlunoId) load() }, [provaAlunoId])

  async function load() {
    const [{ data: pa }, { data: corr }, { data: com }] = await Promise.all([
      dbQuery('provas_aluno', { id: `eq.${provaAlunoId}` }),
      dbQuery('correcoes_prova', { prova_aluno_id: `eq.${provaAlunoId}` }),
      dbQuery('comentarios_prova', { prova_aluno_id: `eq.${provaAlunoId}` }),
    ])
    setComentario(com?.[0] || null)
    const paData = pa?.[0]
    if (!paData) { setLoading(false); return }
    setProvaAluno(paData)

    const [{ data: provaData }, { data: qData }, { data: topData }] = await Promise.all([
      dbQuery('provas_antigas', { id: `eq.${paData.prova_id}` }),
      dbQuery('questoes_prova_antiga', { prova_id: `eq.${paData.prova_id}`, order: 'numero' }),
      dbQuery('topicos', {}, 'id,materia,topico'),
    ])
    setProva(provaData?.[0] || null)
    setQuestoes(qData || [])
    setTopicosDB(topData || [])

    const corrData = corr?.[0] || null
    setCorrecao(corrData)
    if (corrData?.confirmed_at && targetId) loadPosicao(paData.prova_id)
    setLoading(false)
  }

  async function loadPosicao(provaId: string) {
    // RPC SECURITY DEFINER — devolve só (posicao, total). RLS de correcoes_prova
    // impede o aluno de ler correções dos outros, então não dá pra calcular no client.
    const url = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/rpc/posicao_ranking_prova_antiga`
    const token = (() => {
      try {
        const ref = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').replace('https://', '').replace('.supabase.co', '')
        const raw = localStorage.getItem(`sb-${ref}-auth-token`)
        return raw ? JSON.parse(raw).access_token : null
      } catch { return null }
    })()
    try {
      const resp = await fetch(url, {
        method: 'POST',
        headers: {
          apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ p_prova_id: provaId, p_aluno_id: targetId }),
      })
      if (resp.ok) {
        const data = await resp.json()
        const row = Array.isArray(data) ? data[0] : data
        if (row?.posicao && row?.total) setRankingInfo({ pos: row.posicao, total: row.total })
      }
    } catch {
      // silencioso — ranking é informativo
    }
    setRankingLoaded(true)
  }

  function assuntosErrados() {
    if (!correcao || !questoes.length || !prova) return []
    if (prova.modelo === 'multipla_escolha') {
      const resps = correcao.respostas || {}
      return questoes
        .filter(q => resps[String(q.numero)] && resps[String(q.numero)] !== 'acertou')
        .map(q => ({ numero: q.numero, materia: q.materia, tipo: resps[String(q.numero)], topicos: resolverTopicos(q.topicos, topicosDB) }))
    }
    // Discursiva: mesmo critério que a tela de comentário do mentor usa, para
    // ele comentar exatamente as questões que o aluno vê aqui (lib/provas.ts).
    return questoesFracas(correcao.notas, questoes, topicosDB)
  }

  // A linha de correcoes_prova pode já existir SEM correção nenhuma: quem entrega
  // a redação antes de corrigir cria a linha só com pdf_redacao_url (confirmed_at
  // NULL). Nesse caso confirmar a correção é UPDATE — um INSERT esbarraria no
  // unique (prova_aluno_id).
  async function gravarCorrecao(campos: Record<string, any>) {
    if (correcao?.id) {
      return dbUpdate('correcoes_prova', { id: `eq.${correcao.id}`, aluno_id: `eq.${targetId}` }, campos)
    }
    const { error } = await dbInsert('correcoes_prova', [{
      prova_aluno_id: provaAlunoId,
      prova_id: provaAluno.prova_id,
      aluno_id: targetId,
      ...campos,
    }])
    return { error }
  }

  async function confirmarFase1() {
    const nRespondidas = Object.keys(respostasFase1).length
    if (nRespondidas < (prova?.num_questoes || 0)) {
      setErro(`Responda todas as ${prova?.num_questoes} questões. Faltam ${prova.num_questoes - nRespondidas}.`)
      return
    }
    setSaving(true); setErro('')
    const { error } = await gravarCorrecao({
      respostas: respostasFase1,
      confirmed_at: new Date().toISOString(),
    })
    if (error) { setErro(error); setSaving(false); return }
    await load()
    setSaving(false)
    setCorrigindo(false)
  }

  async function confirmarFase2() {
    const nRespondidas = Object.keys(notasFase2).length
    if (nRespondidas < (prova?.num_questoes || 0)) {
      setErro(`Preencha as notas de todas as ${prova?.num_questoes} questões.`)
      return
    }
    setSaving(true); setErro('')

    let pdfUrl = ''
    if (pdfCorrecao) {
      setUploadProgress('Enviando PDF...')
      const path = `correcoes/${targetId}/${provaAlunoId}-${Date.now()}.pdf`
      const { error: upErr } = await supabase.storage.from('provas-antigas').upload(path, pdfCorrecao, { upsert: true })
      if (upErr) { setErro('Erro ao enviar PDF: ' + upErr.message); setSaving(false); return }
      const { data: urlData } = supabase.storage.from('provas-antigas').getPublicUrl(path)
      pdfUrl = urlData.publicUrl
    }

    const { error } = await gravarCorrecao({
      notas: notasFase2,
      // Sem PDF novo numa linha que já existe, preserva o que estiver lá.
      ...(pdfUrl ? { pdf_correcao_url: pdfUrl } : correcao?.id ? {} : { pdf_correcao_url: null }),
      confirmed_at: new Date().toISOString(),
    })
    if (error) { setErro(error); setSaving(false); return }
    await load()
    setSaving(false)
    setCorrigindo(false)
  }

  // Anexar / trocar o PDF depois que a correção já foi confirmada — para quem
  // não enviou na hora. Só atualiza o campo do PDF; notas/respostas ficam iguais.
  async function salvarPdfCorrecao() {
    if (!pdfEdit) { setErroPdf('Selecione um PDF.'); return }
    setSavingPdf(true); setErroPdf('')
    const path = `correcoes/${targetId}/${provaAlunoId}-${Date.now()}.pdf`
    const { error: upErr } = await supabase.storage.from('provas-antigas').upload(path, pdfEdit, { upsert: true })
    if (upErr) { setErroPdf('Erro ao enviar PDF: ' + upErr.message); setSavingPdf(false); return }
    const { data: urlData } = supabase.storage.from('provas-antigas').getPublicUrl(path)
    const { error } = await dbUpdate(
      'correcoes_prova',
      { prova_aluno_id: `eq.${provaAlunoId}`, aluno_id: `eq.${targetId}` },
      { pdf_correcao_url: urlData.publicUrl },
    )
    if (error) { setErroPdf(error); setSavingPdf(false); return }
    await load()
    setSavingPdf(false)
    setEditandoPdf(false)
    setPdfEdit(null)
  }

  // Enviar / trocar o PDF da redação. Vale a qualquer momento — antes ou depois
  // de o aluno corrigir a prova. Se ele ainda não corrigiu, a linha de
  // correcoes_prova nasce aqui só com a redação (confirmed_at NULL), e por isso
  // não conta como "corrigida" em ranking nenhum.
  async function salvarRedacao() {
    if (!pdfRedacao) { setErroRedacao('Selecione um PDF.'); return }
    setSavingRedacao(true); setErroRedacao('')
    const path = `redacoes/${targetId}/${provaAlunoId}-${Date.now()}.pdf`
    const { error: upErr } = await supabase.storage.from('provas-antigas').upload(path, pdfRedacao, { upsert: true })
    if (upErr) { setErroRedacao('Erro ao enviar PDF: ' + upErr.message); setSavingRedacao(false); return }
    const { data: urlData } = supabase.storage.from('provas-antigas').getPublicUrl(path)
    const { error } = await gravarCorrecao({ pdf_redacao_url: urlData.publicUrl })
    if (error) { setErroRedacao(error); setSavingRedacao(false); return }
    await load()
    setSavingRedacao(false)
    setEnviandoRedacao(false)
    setPdfRedacao(null)
  }

  if (loading) return <div style={{ padding: 40, textAlign: 'center', color: '#999' }}>Carregando...</div>
  if (!provaAluno || !prova) return <div style={{ padding: 40, textAlign: 'center', color: '#999' }}>Prova não encontrada.</div>

  const jaCorrigida = !!correcao?.confirmed_at
  const errados = jaCorrigida ? assuntosErrados() : []

  // Agrupar erros por matéria
  const errosPorMateria: Record<string, number> = {}
  errados.forEach(e => { errosPorMateria[e.materia] = (errosPorMateria[e.materia] || 0) + 1 })

  return (
    <div style={{ paddingBottom: 80 }}>
      {/* Header */}
      <div style={{ background: 'white', borderBottom: '0.5px solid rgba(0,0,0,0.08)', padding: '16px', position: 'sticky', top: 0, zIndex: 10, display: 'flex', alignItems: 'center', gap: 12 }}>
        <button onClick={() => router.back()} style={{ background: 'none', border: 'none', fontSize: 20, cursor: 'pointer', color: '#999' }}>←</button>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 15, fontWeight: 600 }}>{prova.nome}</div>
          <div style={{ fontSize: 11, color: '#999' }}>
            {prova.tipo.toUpperCase()} · {prova.fase}ª Fase · {prova.num_questoes} questões
          </div>
        </div>
        {jaCorrigida && (
          <span style={{ fontSize: 10, fontWeight: 600, padding: '3px 9px', borderRadius: 10, background: '#DCFCE7', color: '#14532D' }}>
            ✓ Corrigida
          </span>
        )}
      </div>

      <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>

        {/* Data */}
        <div style={{ fontSize: 13, color: '#666' }}>
          📅 Aplicada em {new Date(provaAluno.data + 'T12:00').toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' })}
        </div>

        {/* PDFs: prova + resolução (aluno precisa de ambos para se autocorrigir) */}
        {prova.pdf_url && (
          <a href={prova.pdf_url} target="_blank" rel="noreferrer" style={{
            display: 'flex', alignItems: 'center', gap: 10,
            background: '#F3F0FF', borderRadius: 12, padding: '12px 16px',
            textDecoration: 'none', color: '#5B21B6', fontWeight: 500, fontSize: 14,
          }}>
            <span style={{ fontSize: 20 }}>📄</span>
            Abrir PDF da prova
          </a>
        )}
        {prova.pdf_resolucao_url && (
          <a href={prova.pdf_resolucao_url} target="_blank" rel="noreferrer" style={{
            display: 'flex', alignItems: 'center', gap: 10,
            background: '#FFF7ED', borderRadius: 12, padding: '12px 16px',
            textDecoration: 'none', color: '#EA580C', fontWeight: 500, fontSize: 14,
            border: '0.5px solid rgba(234,88,12,0.25)',
          }}>
            <span style={{ fontSize: 20 }}>📘</span>
            Abrir PDF de resolução
          </a>
        )}

        {/* ── Redação: entrega do PDF ──
            Fora do bloco `jaCorrigida` de propósito — a redação é entregue logo
            depois da prova, muito antes de o aluno se autocorrigir. */}
        {prova.tem_redacao && targetId && (
          <div className="card" style={{ background: '#FFF7ED', border: '0.5px solid rgba(234,88,12,0.2)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <span style={{ fontSize: 18 }}>✍️</span>
              <div style={{ fontSize: 13, fontWeight: 600, color: '#9A3412' }}>Redação</div>
              {correcao?.pdf_redacao_url && (
                <span style={{ marginLeft: 'auto', fontSize: 10, fontWeight: 600, padding: '3px 9px', borderRadius: 10, background: '#DCFCE7', color: '#14532D' }}>
                  ✓ Enviada
                </span>
              )}
            </div>
            <div style={{ fontSize: 12, color: '#7C2D12', marginBottom: 10 }}>
              {correcao?.pdf_redacao_url
                ? 'Sua redação já foi entregue. Você pode trocar o arquivo se precisar.'
                : 'Envie aqui o PDF da sua redação (foto ou digitalização da folha).'}
            </div>

            {correcao?.pdf_redacao_url && (
              <a href={correcao.pdf_redacao_url} target="_blank" rel="noreferrer" style={{ fontSize: 12, color: '#EA580C', display: 'inline-block', marginBottom: 10, fontWeight: 500 }}>
                📎 Ver redação enviada
              </a>
            )}

            {!enviandoRedacao ? (
              <div>
                <button
                  onClick={() => { setEnviandoRedacao(true); setErroRedacao(''); setPdfRedacao(null) }}
                  style={{
                    background: correcao?.pdf_redacao_url ? 'white' : '#f97316',
                    border: correcao?.pdf_redacao_url ? '0.5px solid rgba(234,88,12,0.35)' : 'none',
                    color: correcao?.pdf_redacao_url ? '#EA580C' : 'white',
                    borderRadius: 10, padding: '9px 16px', fontSize: 13, fontWeight: 600,
                    cursor: 'pointer', 
                  }}
                >
                  {correcao?.pdf_redacao_url ? '🔁 Trocar PDF da redação' : '📎 Enviar PDF da redação'}
                </button>
              </div>
            ) : (
              <div>
                <div style={{ fontSize: 11, color: '#999', marginBottom: 6 }}>Tamanho máximo: {MAX_PDF_MB} MB.</div>
                <input
                  type="file"
                  accept="application/pdf"
                  onChange={e => {
                    const f = e.target.files?.[0] || null
                    if (f && f.size > MAX_PDF_BYTES) {
                      setErroRedacao(`PDF muito grande (${(f.size / 1024 / 1024).toFixed(1)} MB). O limite é ${MAX_PDF_MB} MB.`)
                      setPdfRedacao(null)
                      e.target.value = ''
                      return
                    }
                    setErroRedacao('')
                    setPdfRedacao(f)
                  }}
                  style={{ padding: '8px 0', fontSize: 13 }}
                />
                {pdfRedacao && <div style={{ fontSize: 11, color: '#16A34A', marginTop: 4 }}>✓ {pdfRedacao.name}</div>}
                {erroRedacao && <div style={{ color: '#DC2626', fontSize: 12, marginTop: 6 }}>{erroRedacao}</div>}
                <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                  <button
                    onClick={salvarRedacao}
                    disabled={savingRedacao}
                    style={{
                      background: '#f97316', border: 'none', color: 'white',
                      borderRadius: 10, padding: '8px 16px', fontSize: 13, fontWeight: 600,
                      cursor: savingRedacao ? 'default' : 'pointer', 
                      opacity: savingRedacao ? 0.7 : 1,
                    }}
                  >
                    {savingRedacao ? 'Enviando...' : 'Salvar redação'}
                  </button>
                  <button
                    onClick={() => { setEnviandoRedacao(false); setPdfRedacao(null); setErroRedacao('') }}
                    disabled={savingRedacao}
                    style={{
                      background: 'white', border: '0.5px solid rgba(0,0,0,0.15)', color: '#666',
                      borderRadius: 10, padding: '8px 16px', fontSize: 13, fontWeight: 500,
                      cursor: 'pointer', 
                    }}
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            )}
            {!enviandoRedacao && erroRedacao && <div style={{ color: '#DC2626', fontSize: 12, marginTop: 6 }}>{erroRedacao}</div>}
          </div>
        )}

        {/* ── JÁ CORRIGIDA: mostrar resultados ── */}
        {jaCorrigida && (
          <>
            {/* Pontuação */}
            <div className="card">
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 12 }}>Resultado</div>
              {prova.modelo === 'multipla_escolha' ? (
                <>
                  {(() => {
                    const resps: Record<string, string> = correcao.respostas || {}
                    const acertou = Object.values(resps).filter(v => v === 'acertou').length
                    const chute = Object.values(resps).filter(v => v === 'chute').length
                    const besteira = Object.values(resps).filter(v => v === 'besteira').length
                    const naoSabia = Object.values(resps).filter(v => v === 'nao_sabia').length
                    const tempo = Object.values(resps).filter(v => v === 'tempo').length
                    const total = prova.num_questoes
                    // Chute conta como acerto (igual ao ITA). Exatas (Mat/Fís/Quí) é o
                    // critério da posição no ranking — mostramos os dois.
                    const acertosTotal = acertou + chute
                    const EXATAS = ['Matemática', 'Física', 'Química']
                    const totalExatas = questoes.filter(q => EXATAS.includes(q.materia)).length
                    const acertosExatas = questoes.filter(q => {
                      const v = resps[String(q.numero)]
                      return (v === 'acertou' || v === 'chute') && EXATAS.includes(q.materia)
                    }).length
                    return (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 4 }}>
                          <div style={{ fontSize: 32, fontWeight: 700, color: '#16A34A' }}>{acertosTotal}</div>
                          <div style={{ fontSize: 13, color: '#666' }}>acertos de {total} questões</div>
                        </div>
                        {totalExatas > 0 && totalExatas < total && (
                          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, padding: '8px 10px', background: '#F3F0FF', borderRadius: 8, marginBottom: 4 }}>
                            <span style={{ fontSize: 18, fontWeight: 700, color: '#7c3aed' }}>{acertosExatas}</span>
                            <span style={{ fontSize: 12, color: '#6B7280' }}>de {totalExatas} em exatas (Mat/Fís/Quí) · é o que conta pro ranking</span>
                          </div>
                        )}
                        {[
                          { label: 'Acertei', v: acertou, cor: '#16A34A' },
                          { label: 'Acertei no chute', v: chute, cor: '#D97706' },
                          { label: 'Besteira', v: besteira, cor: '#EA580C' },
                          { label: 'Não sabia', v: naoSabia, cor: '#DC2626' },
                          { label: 'Tempo', v: tempo, cor: '#9CA3AF' },
                        ].filter(x => x.v > 0).map(x => (
                          <div key={x.label} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                            <span style={{ color: '#666' }}>{x.label}</span>
                            <span style={{ fontWeight: 600, color: x.cor }}>{x.v}</span>
                          </div>
                        ))}
                      </div>
                    )
                  })()}
                </>
              ) : (
                <>
                  {(() => {
                    const notas = correcao.notas || {}
                    const soma = Object.values(notas).reduce((acc: number, v: any) => acc + Number(v || 0), 0)
                    const total = prova.num_questoes
                    return (
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8 }}>
                          <div style={{ fontSize: 32, fontWeight: 700, color: '#f97316' }}>{soma.toFixed(1)}</div>
                          <div style={{ fontSize: 13, color: '#666' }}>de {total} pontos</div>
                        </div>
                        {correcao.pdf_correcao_url && (
                          <a href={correcao.pdf_correcao_url} target="_blank" rel="noreferrer" style={{ fontSize: 12, color: '#f97316', display: 'inline-block', marginTop: 4 }}>
                            📎 Ver PDF enviado
                          </a>
                        )}
                      </div>
                    )
                  })()}

                  {/* Anexar / trocar o PDF da prova dissertativa depois de corrigir */}
                  <div style={{ marginTop: 12, paddingTop: 12, borderTop: '0.5px solid rgba(0,0,0,0.06)' }}>
                    {!editandoPdf ? (
                      <button
                        onClick={() => { setEditandoPdf(true); setErroPdf(''); setPdfEdit(null) }}
                        style={{
                          background: correcao.pdf_correcao_url ? 'white' : '#FFF7ED',
                          border: '0.5px solid rgba(234,88,12,0.35)', color: '#EA580C',
                          borderRadius: 10, padding: '8px 14px', fontSize: 13, fontWeight: 600,
                          cursor: 'pointer', 
                        }}
                      >
                        {correcao.pdf_correcao_url ? '🔁 Trocar PDF da correção' : '📎 Anexar PDF da correção'}
                      </button>
                    ) : (
                      <div>
                        <div style={{ fontSize: 12, color: '#666', marginBottom: 8 }}>
                          Anexe o PDF da sua prova dissertativa corrigida.{' '}
                          <span style={{ color: '#999' }}>Tamanho máximo: {MAX_PDF_MB} MB.</span>
                        </div>
                        <input
                          type="file"
                          accept="application/pdf"
                          onChange={e => {
                            const f = e.target.files?.[0] || null
                            if (f && f.size > MAX_PDF_BYTES) {
                              setErroPdf(`PDF muito grande (${(f.size / 1024 / 1024).toFixed(1)} MB). O limite é ${MAX_PDF_MB} MB.`)
                              setPdfEdit(null)
                              e.target.value = ''
                              return
                            }
                            setErroPdf('')
                            setPdfEdit(f)
                          }}
                          style={{ padding: '8px 0', fontSize: 13 }}
                        />
                        {pdfEdit && <div style={{ fontSize: 11, color: '#16A34A', marginTop: 4 }}>✓ {pdfEdit.name}</div>}
                        {erroPdf && <div style={{ color: '#DC2626', fontSize: 12, marginTop: 6 }}>{erroPdf}</div>}
                        <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                          <button
                            onClick={salvarPdfCorrecao}
                            disabled={savingPdf}
                            style={{
                              background: '#f97316', border: 'none', color: 'white',
                              borderRadius: 10, padding: '8px 16px', fontSize: 13, fontWeight: 600,
                              cursor: savingPdf ? 'default' : 'pointer', 
                              opacity: savingPdf ? 0.7 : 1,
                            }}
                          >
                            {savingPdf ? 'Enviando...' : 'Salvar PDF'}
                          </button>
                          <button
                            onClick={() => { setEditandoPdf(false); setPdfEdit(null); setErroPdf('') }}
                            disabled={savingPdf}
                            style={{
                              background: 'white', border: '0.5px solid rgba(0,0,0,0.15)', color: '#666',
                              borderRadius: 10, padding: '8px 16px', fontSize: 13, fontWeight: 500,
                              cursor: 'pointer', 
                            }}
                          >
                            Cancelar
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>

            {/* Ranking */}
            {rankingLoaded && rankingInfo && (
              <div className="card" style={{ background: '#F3F0FF' }}>
                <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 4, color: '#5B21B6' }}>Ranking entre alunos</div>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                  <span style={{ fontSize: 28, fontWeight: 700, color: '#f97316' }}>{rankingInfo.pos}º</span>
                  <span style={{ fontSize: 13, color: '#6B7280' }}>de {rankingInfo.total} alunos que fizeram esta prova</span>
                </div>
              </div>
            )}

            {/* Assuntos errados */}
            {errados.length > 0 && (
              <div className="card">
                <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 14 }}>Tópicos para revisar</div>
                {Object.entries(errosPorMateria)
                  .sort((a, b) => b[1] - a[1])
                  .map(([mat, qtd]) => {
                    const qsMateria = errados.filter(e => e.materia === mat)
                    // Tópicos únicos desta matéria (das questões erradas)
                    const topicosUnicos = [...new Set(qsMateria.flatMap(e => e.topicos || []))]
                    return (
                      <div key={mat} style={{ marginBottom: 14, paddingBottom: 14, borderBottom: '0.5px solid rgba(0,0,0,0.06)' }}>
                        {/* Cabeçalho matéria */}
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                          <span style={{ fontSize: 13, fontWeight: 600, color: '#1a1a1a' }}>{mat}</span>
                          <span style={{ fontSize: 11, fontWeight: 600, color: '#DC2626', padding: '2px 8px', background: '#FEE2E2', borderRadius: 8 }}>
                            {qtd} erro{qtd > 1 ? 's' : ''}
                          </span>
                        </div>

                        {/* Tópicos */}
                        {topicosUnicos.length > 0 ? (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginBottom: 8 }}>
                            {topicosUnicos.map(t => (
                              <span key={t} style={{ fontSize: 11, padding: '3px 10px', borderRadius: 20, background: '#FFF7ED', color: '#EA580C', border: '1px solid rgba(234,88,12,0.2)', fontWeight: 500 }}>
                                {t}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <div style={{ fontSize: 11, color: '#999', marginBottom: 6, fontStyle: 'italic' }}>Sem tópicos classificados</div>
                        )}

                        {/* Questões */}
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                          {qsMateria.map(e => (
                            <span key={e.numero} style={{ fontSize: 10, padding: '2px 7px', borderRadius: 6, background: '#FEE2E2', color: '#DC2626', fontWeight: 500 }}>
                              Q{e.numero}
                            </span>
                          ))}
                        </div>
                      </div>
                    )
                  })}
              </div>
            )}
          </>
        )}

        {/* ── Comentários do mentor ── */}
        {/* Fora do bloco `jaCorrigida`: o mentor pode comentar antes de o aluno
            confirmar a correção, e nesse caso o comentário não pode sumir. */}
        {comentario && (comentario.letra || comentario.resolucao || comentario.conteudo || comentario.topicos?.length > 0) && (
          <div className="card" style={{ background: '#F3F0FF', border: '0.5px solid rgba(91,33,182,0.15)' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, marginBottom: 12 }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: '#5B21B6' }}>💬 Comentários do mentor</div>
              {comentario.mentor && <div style={{ fontSize: 11, color: '#7c3aed' }}>{comentario.mentor}</div>}
            </div>

            {([
              ['✍️ Letra e organização', comentario.letra],
              ['🧩 Sobre a resolução',   comentario.resolucao],
              ['📚 O que estudar',       comentario.conteudo],
            ] as [string, string | null][])
              .filter(([, texto]) => !!texto?.trim())
              .map(([titulo, texto]) => (
                <div key={titulo} style={{ marginBottom: 12 }}>
                  <div style={{ fontSize: 11, fontWeight: 600, color: '#6B7280', marginBottom: 4 }}>{titulo}</div>
                  <div style={{ fontSize: 13, color: '#1a1a1a', lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>{texto}</div>
                </div>
              ))}

            {comentario.topicos?.length > 0 && (
              <div style={{ marginBottom: 12 }}>
                <div style={{ fontSize: 11, fontWeight: 600, color: '#6B7280', marginBottom: 6 }}>Tópicos recomendados</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                  {resolverTopicos(comentario.topicos, topicosDB).map(t => (
                    <span key={t} style={{ fontSize: 11, padding: '3px 10px', borderRadius: 20, background: 'white', color: '#5B21B6', border: '1px solid rgba(91,33,182,0.2)', fontWeight: 500 }}>
                      {t}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div style={{ fontSize: 10, color: '#9CA3AF' }}>
              Atualizado em {new Date(comentario.updated_at || comentario.created_at).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })}
            </div>
          </div>
        )}

        {/* ── NÃO CORRIGIDA: botão ou formulário ── */}
        {!jaCorrigida && !corrigindo && (
          <button
            className="btn-primary"
            onClick={() => setCorrigindo(true)}
            style={{ background: '#f97316' }}
          >
            ✏️ Corrigir prova
          </button>
        )}

        {/* ── FORMULÁRIO FASE 1 ── */}
        {!jaCorrigida && corrigindo && prova.modelo === 'multipla_escolha' && (
          <div>
            <div style={{ fontSize: 13, color: '#666', marginBottom: 12 }}>
              Para cada questão, selecione o que aconteceu:
            </div>
            {Array.from({ length: prova.num_questoes }, (_, i) => i + 1).map(num => {
              const resposta = respostasFase1[String(num)]
              return (
                <div key={num} style={{ marginBottom: 10, padding: 12, borderRadius: 10, border: '0.5px solid rgba(0,0,0,0.1)', background: resposta ? '#FAFAFA' : '#FFFBEB' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                    <div style={{ width: 26, height: 26, borderRadius: 6, background: '#EDE9FE', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700, color: '#5B21B6', flexShrink: 0 }}>
                      {num}
                    </div>
                    {questoes.find(q => q.numero === num)?.materia && (
                      <span style={{ fontSize: 11, color: '#999' }}>
                        {questoes.find(q => q.numero === num)?.materia}
                      </span>
                    )}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    {OPCOES_FASE1.map(op => (
                      <button
                        key={op.value}
                        onClick={() => setRespostasFase1(prev => ({ ...prev, [String(num)]: op.value }))}
                        style={{
                          padding: '8px 12px', borderRadius: 8, border: '0.5px solid rgba(0,0,0,0.1)',
                          background: resposta === op.value ? op.bg : 'white',
                          color: resposta === op.value ? op.cor : '#666',
                          fontWeight: resposta === op.value ? 600 : 400,
                          fontSize: 12, cursor: 'pointer', 
                          textAlign: 'left',
                        }}
                      >
                        {op.label}
                      </button>
                    ))}
                  </div>
                </div>
              )
            })}

            {erro && <div style={{ color: '#DC2626', fontSize: 13, marginTop: 8 }}>{erro}</div>}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}>
              <button className="btn-primary" onClick={confirmarFase1} disabled={saving} style={{ background: '#f97316' }}>
                {saving ? 'Salvando...' : 'Confirmar correção'}
              </button>
              <button className="btn-secondary" onClick={() => setCorrigindo(false)}>Cancelar</button>
            </div>
          </div>
        )}

        {/* ── FORMULÁRIO FASE 2 ── */}
        {!jaCorrigida && corrigindo && prova.modelo === 'discursiva' && (
          <div>
            <div style={{ fontSize: 13, color: '#666', marginBottom: 12 }}>
              Envie o PDF da sua correção e informe a nota de cada questão (0 a 1):
            </div>

            <div style={{ marginBottom: 14 }}>
              <label>PDF da sua correção (opcional)</label>
              <div style={{ fontSize: 11, color: '#999', marginBottom: 4 }}>Tamanho máximo: {MAX_PDF_MB} MB.</div>
              <input
                type="file"
                accept="application/pdf"
                onChange={e => {
                  const f = e.target.files?.[0] || null
                  if (f && f.size > MAX_PDF_BYTES) {
                    setErro(`PDF muito grande (${(f.size / 1024 / 1024).toFixed(1)} MB). O limite é ${MAX_PDF_MB} MB.`)
                    setPdfCorrecao(null)
                    e.target.value = ''
                    return
                  }
                  setErro('')
                  setPdfCorrecao(f)
                }}
                style={{ padding: '8px 0' }}
              />
              {pdfCorrecao && <div style={{ fontSize: 11, color: '#16A34A', marginTop: 4 }}>✓ {pdfCorrecao.name}</div>}
            </div>

            {Array.from({ length: prova.num_questoes }, (_, i) => i + 1).map(num => {
              const nota = notasFase2[String(num)]
              const questao = questoes.find(q => q.numero === num)
              return (
                <div key={num} style={{ marginBottom: 10, padding: 12, borderRadius: 10, border: '0.5px solid rgba(0,0,0,0.1)', background: nota !== undefined ? '#FAFAFA' : '#FFFBEB' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                    <div style={{ width: 26, height: 26, borderRadius: 6, background: '#EDE9FE', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700, color: '#5B21B6', flexShrink: 0 }}>
                      {num}
                    </div>
                    {questao?.materia && <span style={{ fontSize: 11, color: '#999' }}>{questao.materia}</span>}
                    <div style={{ flex: 1 }} />
                    <span style={{ fontSize: 13, fontWeight: 700, color: nota !== undefined ? '#f97316' : '#ccc' }}>
                      {nota !== undefined ? nota.toFixed(1) : '—'}
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                    {[0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0].map(v => (
                      <button
                        key={v}
                        onClick={() => setNotasFase2(prev => ({ ...prev, [String(num)]: v }))}
                        style={{
                          width: 38, height: 32, borderRadius: 8, border: '0.5px solid rgba(0,0,0,0.12)',
                          background: nota === v ? '#f97316' : 'white',
                          color: nota === v ? 'white' : '#444',
                          fontSize: 11, fontWeight: nota === v ? 700 : 400,
                          cursor: 'pointer', 
                        }}
                      >
                        {v.toFixed(1)}
                      </button>
                    ))}
                  </div>
                </div>
              )
            })}

            {erro && <div style={{ color: '#DC2626', fontSize: 13, marginTop: 8 }}>{erro}</div>}
            {uploadProgress && <div style={{ color: '#f97316', fontSize: 13 }}>{uploadProgress}</div>}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}>
              <button className="btn-primary" onClick={confirmarFase2} disabled={saving} style={{ background: '#f97316' }}>
                {saving ? uploadProgress || 'Salvando...' : 'Confirmar correção'}
              </button>
              <button className="btn-secondary" onClick={() => setCorrigindo(false)}>Cancelar</button>
            </div>
          </div>
        )}
      </div>

      <Nav />
    </div>
  )
}
