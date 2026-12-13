'use client'
import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Nav from '@/components/Nav'
import { useAuth } from '@/contexts/AuthContext'
import { CORES_MATERIA } from '@/lib/agenda'
import { FolderOpen, ExternalLink, FileText } from 'lucide-react'

// Listas de revisão da reta final — hospedadas no Drive.
// A tarefa de cada aluno aponta a lista específica; aqui fica o conjunto completo.
const F = (id: string) => `https://drive.google.com/file/d/${id}/view`
const PASTA = (id: string) => `https://drive.google.com/drive/folders/${id}`
const CAD = (id: string) => `https://militares.estrategia.com/cadernos-e-simulados/cadernos/${id}`

type Lista = { titulo: string; url: string }
type Materia = { materia: string; pasta: string; listas: Lista[] }

const MATERIAS: Materia[] = [
  {
    materia: 'Física',
    pasta: PASTA('1vyZmKfp1uHpvXpjHSu6LrYQ5dy8Zz5cR'),
    listas: [
      { titulo: 'Cinemática', url: F('1XAaECwOQyqUDviGAPMUbyVf9JlE_MrSa') },
      { titulo: 'Dinâmica', url: F('1gzXOs-viHJ5BBUqpZ_Yp79SfrkBP0gqo') },
      { titulo: 'Estática', url: F('1I_pDmfLDe7v0gKxvH8TTss75006vTTjl') },
      { titulo: 'Trabalho e Energia', url: F('1QffsqgFQQJMY3lnT3B7EH3voRihx-KY3') },
      { titulo: 'Quantidade de Movimento', url: F('1vLAHxDg7gFFAdrPhNvi-2rPEBBQBR2xo') },
      { titulo: 'Gravitação', url: F('1naeFuhWjGN9gSnZxvbLZSKF57wbtt9Az') },
      { titulo: 'Hidrostática e Hidrodinâmica', url: F('1n93KUeWqTP1Myc8WJkNeX_BAxahHGW_r') },
      { titulo: 'Ondulatória', url: F('1HzLPWB4citksECp0Rs0UHpzS6Tn-Zm7C') },
      { titulo: 'Óptica Geométrica', url: F('1sOy4yXNadd-dpweRk2kS8HXFujPrSIYN') },
      { titulo: 'Termologia', url: F('1-qUrGdT4Sl4mnNmn8kMesIk3dp4CRyW-') },
      { titulo: 'Termodinâmica', url: F('1X4bTEchxOtKxFrzIXuF2bF4m2IWPQkNJ') },
      { titulo: 'Eletrostática', url: F('1XViSE3x7t4CRF1zHEw3VUgtAb7mMRWzP') },
      { titulo: 'Eletrodinâmica', url: F('1LPAc96nq4PDtsp8bBp7WBxODSTgvFJyV') },
      { titulo: 'Capacitores', url: F('1ErLP1XBs1jUNBFh-VcX9S2j1KpI8QaDC') },
      { titulo: 'Eletromagnetismo', url: F('1NvnTP9GojRmW39w6X9UJFC3sMUh1HXrb') },
      { titulo: 'Física Moderna', url: F('19y88pI9FCXZal4UM0prrGB6wnc8AuchZ') },
    ],
  },
  {
    materia: 'Matemática',
    pasta: PASTA('1JT8uqOt5W5mMKXZBJilovMNY9M2UEvoV'),
    listas: [
      { titulo: 'Teoria elementar dos conjuntos', url: CAD('b87ee571-8219-486b-8921-ffeb17c05ce7') },
      { titulo: 'Sequências e progressões', url: CAD('89c2e465-2d8d-467f-bdd7-c0e079c48173') },
      { titulo: 'Funções', url: CAD('1a7dbbb2-2eca-4640-ac70-9f817e6ccd27') },
      { titulo: 'Trigonometria', url: CAD('7e742ad4-64b4-435c-9602-92b013d25343') },
      { titulo: 'Números complexos', url: CAD('82f85bb3-0353-47fc-a711-396c216a865f') },
      { titulo: 'Polinômios e equações algébricas', url: CAD('0de1c3c2-a1ed-4f91-a002-2fc18faf498f') },
      { titulo: 'Análise combinatória', url: CAD('12a62d1e-cb4a-4805-ba87-1b532319dc00') },
      { titulo: 'Probabilidade', url: CAD('b0e571ae-9bbf-4095-b391-7b6afd7038ba') },
      { titulo: 'Matrizes', url: CAD('5bcfff6e-b945-415f-9528-cd459be1391d') },
      { titulo: 'Determinantes', url: CAD('951591d8-4e96-4c36-b0a2-6929696eb9dd') },
      { titulo: 'Sistemas lineares', url: CAD('a3004bdb-f19a-4001-9c34-6c9251bbcba8') },
      { titulo: 'Geometria plana', url: CAD('56c71b54-6f20-47bb-94bc-d885dae08943') },
      { titulo: 'Geometria analítica plana', url: CAD('8c93679f-a208-4888-8875-6ecc7d51a254') },
      { titulo: 'Geometria espacial', url: CAD('f461ce71-a81a-4569-a2ee-8b0d737bb388') },
    ],
  },
  {
    materia: 'Química',
    pasta: PASTA('1RbjBcPRPj8_yTHIFRR77VbOz7kJPrL6G'),
    listas: [
      { titulo: 'Estrutura atômica', url: F('1Rd7Hp0HEofaupLn0irt8cpDWy4LswVpG') },
      { titulo: 'Tabela Periódica', url: F('1INXdFWDRM6TiNHuSWs5IMpQ6ZrkCEbla') },
      { titulo: 'Geometria Molecular', url: F('1PBgHndUImwvJ30IBnv5-bpC5urt5gkWM') },
      { titulo: 'Estequiometria', url: F('1CDh07_Vi4C7oYfVM68m-hmuvrVd97Av4') },
      { titulo: 'Soluções', url: F('1bGjUo4te71W6oOqnRTITwFz83MtR_uyJ') },
      { titulo: 'Propriedades Coligativas', url: F('1mfidiMMIXdX5SEtvmEupw86HBJKc85aN') },
      { titulo: 'Cinética Química', url: F('1fFibVvfu2HLaPDFIp1cv2c_o_GMYUU-t') },
      { titulo: 'Equilíbrio Químico', url: F('1jZpS58Me_jrz4-xuZOwxCREiCiiLCsup') },
      { titulo: 'Equilíbrio Iônico', url: F('1qHd5L1B1qPDFzXTNSVhQQ5tRZq0OSfbD') },
      { titulo: 'Termoquímica e Termodinâmica', url: F('1QDsLPhjSTP7jgtFz2vIYtouQE86Kkm4H') },
      { titulo: 'Eletroquímica', url: F('1FpjsOIjPydC0NjH7vVUjxp0N_GNMUm1W') },
      { titulo: 'Radioatividade', url: F('190i3DFoOdIv1O9vcc39IDVA9B4-jdRdx') },
      { titulo: 'Química Inorgânica (geral)', url: F('12DVSJbJ46RKsSqVMwtYxMQAA2rGHEEzZ') },
      { titulo: 'Química Orgânica (geral)', url: F('1IiQuRRmuhqOC35mXuRj1TTKE1tjaLGvl') },
    ],
  },
]

export default function Materiais() {
  const { verticalAtiva } = useAuth()
  const router = useRouter()

  useEffect(() => {
    if (verticalAtiva === 'Medicina') router.replace('/med/alunos')
  }, [verticalAtiva])

  return (
    <div style={{ paddingBottom: 80 }}>
      <div style={{ background: 'white', borderBottom: '0.5px solid rgba(0,0,0,0.08)', padding: '16px', position: 'sticky', top: 0, zIndex: 10 }}>
        <div style={{ fontSize: 17, fontWeight: 600 }}>Materiais</div>
      </div>

      <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div className="card" style={{ padding: 14, fontSize: 13, color: '#555', lineHeight: 1.5 }}>
          Listas de revisão da reta final. Sua <b>tarefa</b> já aponta a lista específica de cada tópico —
          aqui você acessa o <b>conjunto completo</b>, se quiser complementar. Faça um pouco por dia, no seu ritmo.
        </div>

        {MATERIAS.map(m => {
          const cor = CORES_MATERIA[m.materia] || '#f97316'
          return (
            <div key={m.materia} className="card" style={{ padding: 0, overflow: 'hidden' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '12px 14px', borderBottom: '0.5px solid rgba(0,0,0,0.06)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ width: 10, height: 10, borderRadius: '50%', background: cor, flexShrink: 0 }} />
                  <span style={{ fontSize: 15, fontWeight: 600 }}>{m.materia}</span>
                  <span style={{ fontSize: 12, color: '#999' }}>{m.listas.length} listas</span>
                </div>
                <a href={m.pasta} target="_blank" rel="noopener noreferrer" style={{
                  display: 'inline-flex', alignItems: 'center', gap: 6, textDecoration: 'none',
                  background: cor, color: 'white', borderRadius: 9, padding: '7px 12px', fontSize: 12, fontWeight: 600, flexShrink: 0,
                }}>
                  <FolderOpen size={14} strokeWidth={2} /> Abrir todas
                </a>
              </div>
              <div>
                {m.listas.map((l, i) => (
                  <a key={l.titulo} href={l.url} target="_blank" rel="noopener noreferrer" style={{
                    display: 'flex', alignItems: 'center', gap: 10, padding: '11px 14px', textDecoration: 'none',
                    color: '#333', borderTop: i === 0 ? 'none' : '0.5px solid rgba(0,0,0,0.05)',
                  }}>
                    <FileText size={15} color={cor} strokeWidth={1.7} style={{ flexShrink: 0 }} />
                    <span style={{ flex: 1, fontSize: 13.5 }}>{l.titulo}</span>
                    <ExternalLink size={14} color="#bbb" strokeWidth={1.7} style={{ flexShrink: 0 }} />
                  </a>
                ))}
              </div>
            </div>
          )
        })}
      </div>

      <Nav />
    </div>
  )
}
