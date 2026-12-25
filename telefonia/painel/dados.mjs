// Camada de dados do painel. Duas fontes com a mesma interface:
//  - real: Supabase, com login. O banco só entrega os casos a quem está em "administradores".
//  - demonstração: casos fictícios em memória, para ver a tela sem login. Nada é gravado.

const DIA = 86400000;

// Código do link privado do cliente (64 caracteres hexadecimais) e o resumo que vai para o banco.
function novoCodigo() {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}
async function resumoDoCodigo(codigo) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(codigo));
  return Array.from(new Uint8Array(d), (x) => x.toString(16).padStart(2, '0')).join('');
}

export function criarDemo(agora = new Date()) {
  const ha = (dias) => new Date(agora.getTime() - dias * DIA).toISOString();
  const caso = (n, nome, categoria, operadora, uf, cidade, etapa, dias, situacao, extra = {}) => ({
    id: `demo-${n}`, criado_em: ha(dias), atualizado_em: ha(Math.max(0, dias - 1)), situacao, etapa_kanban: etapa,
    categoria, operadora, uf, nome, email: `cliente${n}@exemplo.test`, telefone: '(00) 90000-0000', cidade,
    consentimento_em: ha(dias), consentimento_versao: '1', versao_regras: '2026-12-21', origem: n % 2 ? 'site' : 'instagram',
    triagem: { segue: true },
    dados: {
      cliente: { endereco: { uf } }, caso: { categoria, operadora, data_fato: ha(dias + 60).slice(0, 10) },
      debito_cedido: 'nao', negativacoes_anteriores: 'nao', acao_anterior: false,
      negativacao: categoria === 'negativacao_indevida' ? { existe: true, credor: 'OPERADORA EXEMPLO S.A.' } : { existe: false, credor: null },
      ...extra,
    },
  });
  const casos = [
    caso(1, 'Maria Exemplo da Silva', 'negativacao_indevida', 'vivo', 'SC', 'Criciúma', 'triagem', 0, 'ENTRADA_RECEBIDA'),
    caso(2, 'João Exemplo Pereira', 'servico_nao_contratado', 'claro', 'SP', 'Campinas', 'triagem', 1, 'PENDENTE_DOCUMENTOS', { estimativa: { pago: 439.8, em_aberto: 219.9 } }),
    caso(3, 'Ana Exemplo Costa', 'suspensao_indevida', 'tim', 'RS', 'Porto Alegre', 'triagem', 3, 'REVISAO_MANUAL'),
    caso(4, 'Carlos Exemplo Souza', 'negativacao_indevida', 'claro', 'SC', 'Tubarão', 'contratado', 6, 'APTO_CONTRATACAO'),
    caso(5, 'Paula Exemplo Lima', 'cancelamento_ignorado', 'vivo', 'SP', 'Santos', 'peça pronta', 9, 'APTO_CONTRATACAO', { estimativa: { pago: 600, em_aberto: 0 } }),
    caso(6, 'Bruno Exemplo Alves', 'negativacao_indevida', 'tim', 'RS', 'Caxias do Sul', 'protocolado', 20, 'APTO_CONTRATACAO'),
    caso(7, 'Rita Exemplo Nunes', 'portabilidade_falha', 'oi', 'SC', 'Içara', 'audiência', 41, 'APTO_CONTRATACAO'),
    caso(8, 'Luiz Exemplo Rocha', 'suspensao_indevida', 'vivo', 'SC', 'Araranguá', 'encerrado', 75, 'RESOLVIDO_SEM_PROCESSO'),
  ];
  const recusa = (n, dias, uf, codigos, categoria = 'negativacao_indevida') => ({ id: n, quando: ha(dias), uf, categoria, operadora: 'vivo', codigos });
  const recusas = [
    recusa(1, 1, 'PR', ['DOMICILIO_FORA_DOS_ESTADOS']), recusa(2, 2, 'SC', ['CREDOR_FORA_DO_ATENDIMENTO']),
    recusa(3, 4, 'SP', ['VALOR_ABAIXO_DO_MINIMO'], 'servico_nao_contratado'), recusa(4, 8, 'SP', ['VALOR_ABAIXO_DO_MINIMO'], 'servico_nao_contratado'),
    recusa(5, 11, 'MG', ['DOMICILIO_FORA_DOS_ESTADOS']), recusa(6, 15, 'RS', ['DEBITO_CEDIDO']),
    recusa(7, 19, 'SC', ['VALOR_ABAIXO_DO_MINIMO'], 'cancelamento_ignorado'), recusa(8, 50, 'SC', ['ACAO_IGUAL_JA_PROPOSTA']),
  ];
  const eventos = [
    { id: 1, caso_id: 'demo-4', quando: ha(4), tipo: 'etapa', detalhe: { de: 'triagem', para: 'contratado' } },
    { id: 2, caso_id: 'demo-3', quando: ha(2), tipo: 'nota', detalhe: { texto: 'Conferir se a conta estava em dia na data do bloqueio.' } },
  ];
  let seq = 100;
  return {
    modo: 'demo',
    async usuario() { return { email: 'demonstração' }; },
    async ehAdmin() { return true; },
    async entrar() {}, async sair() {},
    async casos() { return [...casos].sort((a, b) => b.criado_em.localeCompare(a.criado_em)); },
    async recusas() { return [...recusas]; },
    async eventos(casoId) { return eventos.filter((e) => e.caso_id === casoId).sort((a, b) => b.quando.localeCompare(a.quando)); },
    async mover(c, para) {
      const alvo = casos.find((x) => x.id === c.id);
      eventos.push({ id: ++seq, caso_id: c.id, quando: new Date().toISOString(), tipo: 'etapa', detalhe: { de: alvo.etapa_kanban, para } });
      alvo.etapa_kanban = para; alvo.atualizado_em = new Date().toISOString();
    },
    async anotar(casoId, texto) { eventos.push({ id: ++seq, caso_id: casoId, quando: new Date().toISOString(), tipo: 'nota', detalhe: { texto } }); },
    async documentos(casoId) { return casoId === 'demo-2' ? [{ id: 'd1', tipo: 'fatura', descricao: 'Fatura de 08/2026', nome_original: 'fatura-08.pdf', caminho: null }] : []; },
    async linkDoDocumento() { return null; },
    async novoLink(c) { eventos.push({ id: ++seq, caso_id: c.id, quando: new Date().toISOString(), tipo: 'novo_link', detalhe: {} }); return novoCodigo(); },
    async apagar(c) { const i = casos.findIndex((x) => x.id === c.id); if (i >= 0) casos.splice(i, 1); },
  };
}

export async function criarReal(config) {
  const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
  const sb = createClient(config.url, config.chave);
  const ok = ({ data, error }) => { if (error) throw error; return data; };
  return {
    modo: 'real',
    async usuario() { return (await sb.auth.getSession()).data.session?.user ?? null; },
    async ehAdmin() { return ok(await sb.rpc('eh_admin')) === true; },
    async entrar(email, senha) { ok(await sb.auth.signInWithPassword({ email, password: senha })); },
    async sair() { await sb.auth.signOut(); },
    async casos() { return ok(await sb.from('casos').select('*').order('criado_em', { ascending: false })); },
    async recusas() {
      const desde = new Date(Date.now() - 120 * DIA).toISOString();
      return ok(await sb.from('recusas').select('id, quando, uf, categoria, operadora, codigos').gte('quando', desde));
    },
    async eventos(casoId) { return ok(await sb.from('eventos').select('*').eq('caso_id', casoId).order('quando', { ascending: false })); },
    async mover(c, para) {
      ok(await sb.from('casos').update({ etapa_kanban: para }).eq('id', c.id).select('id'));
      ok(await sb.from('eventos').insert({ caso_id: c.id, tipo: 'etapa', detalhe: { de: c.etapa_kanban, para } }));
    },
    async anotar(casoId, texto) { ok(await sb.from('eventos').insert({ caso_id: casoId, tipo: 'nota', detalhe: { texto } })); },
    async documentos(casoId) { return ok(await sb.from('documentos').select('*').eq('caso_id', casoId).order('criado_em')); },
    // Endereço temporário (2 minutos) para abrir um arquivo do bucket privado.
    async linkDoDocumento(caminho) { return ok(await sb.storage.from('documentos').createSignedUrl(caminho, 120)).signedUrl; },
    // Troca o código do link do cliente. O banco guarda só o resumo; o código é devolvido uma vez, para ser enviado.
    async novoLink(c) {
      const codigo = novoCodigo();
      const mudou = ok(await sb.from('casos').update({ codigo_resumo: await resumoDoCodigo(codigo) }).eq('id', c.id).select('id'));
      if (!mudou.length) throw new Error('link não trocado');
      ok(await sb.from('eventos').insert({ caso_id: c.id, tipo: 'novo_link', detalhe: {} }));
      return codigo;
    },
    // Apaga os arquivos do caso e depois o caso; documentos e histórico saem junto no banco.
    async apagar(c) {
      const docs = ok(await sb.from('documentos').select('caminho').eq('caso_id', c.id));
      if (docs.length) ok(await sb.storage.from('documentos').remove(docs.map((d) => d.caminho)));
      const apagados = ok(await sb.from('casos').delete().eq('id', c.id).select('id'));
      if (!apagados.length) throw new Error('caso não apagado');
    },
  };
}
