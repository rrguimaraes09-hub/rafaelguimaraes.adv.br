// Contas e rótulos do painel. Funções puras, testadas em test/painel.test.mjs.

export const ETAPAS = [
  'triagem', 'aguardando tentativa prévia', 'contratado', 'peça pronta', 'revisado',
  'protocolado', 'audiência', 'sentença', 'cumprimento', 'pago', 'encerrado',
];

export const ROTULO_CATEGORIA = {
  servico_nao_contratado: 'Serviço não contratado',
  cancelamento_ignorado: 'Cancelamento ignorado',
  portabilidade_falha: 'Falha na portabilidade',
  suspensao_indevida: 'Suspensão da linha',
  negativacao_indevida: 'Negativação indevida',
};

export const ROTULO_RECUSA = {
  DOMICILIO_FORA_DOS_ESTADOS: 'Domicílio fora dos estados atendidos',
  DEBITO_CEDIDO: 'Débito cedido a terceiro',
  CREDOR_FORA_DO_ATENDIMENTO: 'Credor fora do atendimento',
  NEGATIVACAO_ANTERIOR_LEGITIMA: 'Negativação anterior legítima',
  PRESCRICAO: 'Fato prescrito',
  VALOR_ABAIXO_DO_MINIMO: 'Valor abaixo do mínimo',
  ACAO_IGUAL_JA_PROPOSTA: 'Ação igual já proposta',
  CATEGORIA_NAO_ATENDIDA: 'Situação fora das categorias',
  OPERADORA_NAO_ATENDIDA: 'Operadora fora do atendimento',
};

export const ROTULO_DOCUMENTO = {
  procuracao: 'Procuração', documento_identidade: 'Documento de identidade', declaracao_residencia: 'Declaração de residência',
  comprovante_residencia: 'Comprovante de residência', fatura: 'Fatura', comprovante_pagamento: 'Comprovante de pagamento',
  comprovante_cancelamento: 'Prova do cancelamento', comprovante_portabilidade: 'Prova da portabilidade', prova_suspensao: 'Prova da suspensão',
  extrato_negativacao: 'Extrato de negativação', protocolo_operadora: 'Protocolo da operadora', reclamacao_consumidor_gov: 'Reclamação no consumidor.gov.br', comprovante_entrada: 'Comprovante do Pix da entrada', outro: 'Outro',
};

// O que a última triagem apontou, em linhas para o advogado (com os motivos internos).
export function linhasDaTriagem(t) {
  if (!t || typeof t !== 'object') return [];
  return [
    ...(t.recusas ?? []).map((r) => `Recusa: ${r.motivo}`),
    ...(t.erros ?? []).map((e) => `Falta dado: ${e.mensagem}`),
    ...(t.pendencias_documentos ?? []).map((p) => `Falta documento: ${p.descricao}`),
    ...(t.tentativa_previa?.passos ?? []).map((p) => `Tentativa prévia: ${p}`),
    ...(t.alertas ?? []).map((a) => `Revisar: ${a.mensagem}`),
    ...(t.configuracao_pendente ?? []).map((c) => `Configuração: ${c}`),
    ...(t.pedidos?.length ? [`Pedidos previstos: ${t.pedidos.map((p) => p.objeto).join('; ')}.`] : []),
  ];
}

export const ROTULO_SITUACAO = {
  ENTRADA_RECEBIDA: 'Entrada recebida, aguardando dados e documentos',
  DADOS_INCOMPLETOS: 'Dados incompletos',
  PENDENTE_DOCUMENTOS: 'Faltam documentos',
  AGUARDANDO_TENTATIVA_PREVIA: 'Aguardando tentativa prévia',
  REVISAO_MANUAL: 'Aguarda revisão do advogado',
  APTO_CONTRATACAO: 'Apto para contratação',
  RESOLVIDO_SEM_PROCESSO: 'Resolvido sem processo',
  RECUSADO: 'Recusado',
};

const NOME_OPERADORA = { vivo: 'Vivo', claro: 'Claro', tim: 'TIM', oi: 'Oi' };
export function nomeOperadora(id, outra) {
  if (id === 'outra') return outra ? `Outra: ${outra}` : 'Outra';
  return NOME_OPERADORA[id] ?? String(id ?? '');
}

export function dataBR(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso ?? ''));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
}

export function diasDesde(iso, agora = new Date()) {
  const t = new Date(iso).getTime();
  return Number.isFinite(t) ? Math.max(0, Math.floor((agora.getTime() - t) / 86400000)) : null;
}

// Números do topo do painel. A taxa de recusa compara as recusas da triagem de entrada
// com tudo o que chegou ao formulário no período (recusas mais casos aceitos).
export function indicadores(casos, recusas, agora = new Date(), dias = 30) {
  const desde = agora.getTime() - dias * 86400000;
  const noPeriodo = (iso) => new Date(iso).getTime() >= desde;
  const porEtapa = Object.fromEntries(ETAPAS.map((e) => [e, 0]));
  for (const c of casos) if (c.etapa_kanban in porEtapa) porEtapa[c.etapa_kanban] += 1;
  const casosPeriodo = casos.filter((c) => noPeriodo(c.criado_em)).length;
  const recusasPeriodo = recusas.filter((r) => noPeriodo(r.quando));
  const entradas = casosPeriodo + recusasPeriodo.length;
  const contagem = {};
  for (const r of recusasPeriodo) for (const cod of r.codigos ?? []) contagem[cod] = (contagem[cod] ?? 0) + 1;
  return {
    dias,
    total: casos.length,
    ativos: casos.filter((c) => c.etapa_kanban !== 'encerrado').length,
    porEtapa,
    entradasPeriodo: entradas,
    casosPeriodo,
    recusasPeriodo: recusasPeriodo.length,
    taxaRecusa: entradas ? Math.round((recusasPeriodo.length / entradas) * 100) : null,
    motivos: Object.entries(contagem).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])),
  };
}

// Respostas do formulário em linhas legíveis, para a tela de detalhe.
export function descreverRespostas(dados) {
  const d = dados ?? {};
  const simNao = (v) => (v === true ? 'Sim' : v === false ? 'Não' : '');
  const linhas = [
    ['Quando começou', dataBR(d.caso?.data_fato)],
    ['Operadora', nomeOperadora(d.caso?.operadora, d.caso?.operadora_outra)],
    ['Negativação', d.negativacao?.existe ? `Sim, credor no extrato: ${d.negativacao.credor ?? ''}` : simNao(d.negativacao?.existe)],
    ['Dívida transferida a outra empresa', { nao: 'Não', sim: 'Sim', nao_sei: 'Não sabe' }[d.debito_cedido] ?? ''],
    ['Outras anotações', { nao: 'Não', sim_legitima: 'Sim, de dívida que reconhece', sim_contestada: 'Sim, que também não reconhece' }[d.negativacoes_anteriores] ?? ''],
    ['Já existe ação', simNao(d.acao_anterior)],
  ];
  if (d.estimativa) {
    const reais = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    linhas.push(['Já pago (estimativa)', reais(d.estimativa.pago)], ['Em aberto (estimativa)', reais(d.estimativa.em_aberto)]);
  }
  return linhas.filter(([, v]) => v !== '');
}
