// Área do cliente. Abre o caso pelo código do link (parte depois do "#"), mostra o que falta,
// envia documentos ao bucket privado e guarda os dados completos. Quem decide tudo é o servidor.
import CONFIG from './config.mjs';

const $ = (id) => document.getElementById(id);
const el = (tag, classe, texto) => { const e = document.createElement(tag); if (classe) e.className = classe; if (texto !== undefined) e.textContent = texto; return e; };
const ERRO_GERAL = 'Não foi possível concluir agora. Tente de novo em alguns minutos.';
const ETAPA_PARA_CLIENTE = {
  triagem: 'Recebido', 'aguardando tentativa prévia': 'Aguardando a tentativa de solução com a operadora', contratado: 'Contratado',
  'peça pronta': 'Petição em preparação', revisado: 'Petição revisada pelo advogado', protocolado: 'Ação protocolada', 'audiência': 'Aguardando audiência',
  'sentença': 'Aguardando sentença', cumprimento: 'Em cumprimento de sentença', pago: 'Pago', encerrado: 'Encerrado',
};

let codigo = null;
let caso = null;
let armazenamento = null;

const pegar = (o, caminho) => caminho.split('.').reduce((a, k) => a?.[k], o);
function por(o, caminho, v) {
  const ks = caminho.split('.');
  let a = o;
  for (const k of ks.slice(0, -1)) a = a[k] ??= {};
  a[ks.at(-1)] = v;
}

async function pedir(corpo) {
  const r = await fetch(CONFIG.area, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: CONFIG.chave }, body: JSON.stringify({ codigo, ...corpo }) });
  return { status: r.status, corpo: await r.json().catch(() => ({})) };
}

function avisar(id, texto) { $(id).textContent = texto ?? ''; $(id).hidden = !texto; }

async function comBotao(form, idAviso, acao) {
  const botao = form.querySelector('button[type="submit"]');
  botao.disabled = true;
  avisar(idAviso, null);
  try { await acao(); } catch (erro) { console.error(erro); avisar(idAviso, ERRO_GERAL); } finally { botao.disabled = false; }
}

// ----------------------------------------------------------------- desenho
function opcoesDeDocumento(select, atual) {
  select.replaceChildren(new Option('Nenhum (ainda não enviei)', ''));
  for (const d of caso.documentos) select.append(new Option(`${d.tipo_nome}: ${d.descricao || d.nome || 'arquivo'}`, d.id));
  select.value = caso.documentos.some((d) => d.id === atual) ? atual : '';
}

function linhaDeCobranca(c = {}) {
  const div = el('div', 'cobranca');
  const campo = (rotulo, input) => { const l = el('label', null, rotulo); l.append(input); return l; };
  const entrada = (tipo, chave, valor) => { const i = document.createElement('input'); i.type = tipo; i.dataset.c = chave; if (valor !== undefined && valor !== null) i.value = valor; return i; };
  const selecao = (chave, atual) => { const s = document.createElement('select'); s.dataset.c = chave; s.className = 'sel-doc-cobranca'; s.dataset.atual = atual ?? ''; opcoesDeDocumento(s, atual); return s; };
  const pago = entrada('checkbox', 'pago'); pago.checked = c.pago === true;
  const valor = entrada('number', 'valor', c.valor); valor.min = '0'; valor.step = '0.01';
  const remover = el('button', 'secundario', 'Remover'); remover.type = 'button';
  remover.addEventListener('click', () => div.remove());
  const marcar = el('label', 'marcar'); marcar.append(pago, el('span', null, 'Paguei esta fatura'));
  div.append(
    campo('Mês da fatura', entrada('month', 'referencia', c.referencia)),
    campo('Vencimento', entrada('date', 'vencimento', c.vencimento)),
    campo('O que foi cobrado', entrada('text', 'descricao', c.descricao)),
    campo('Valor cobrado indevidamente (R$)', valor),
    campo('Fatura enviada', selecao('doc_fatura', c.doc_fatura)),
    marcar,
    campo('Data do pagamento', entrada('date', 'data_pagamento', c.data_pagamento)),
    campo('Comprovante enviado', selecao('doc_pagamento', c.doc_pagamento)),
    remover,
  );
  return div;
}

function desenhar(preencher) {
  $('s-nome').textContent = caso.nome;
  $('s-sub').textContent = `${caso.categoria_nome}. Situação: ${ETAPA_PARA_CLIENTE[caso.etapa] ?? caso.etapa}.`;
  $('s-mensagem').textContent = caso.mensagem ?? 'Complete os dados abaixo e envie os documentos.';
  $('situacao').className = ['APTO_CONTRATACAO', 'REVISAO_MANUAL'].includes(caso.situacao) ? 'resultado positivo' : 'resultado';

  const lista = $('lista-docs');
  lista.replaceChildren();
  if (!caso.documentos.length) lista.append(el('li', null, 'Nenhum documento enviado ainda.'));
  for (const d of caso.documentos) {
    const li = el('li', null, `${d.tipo_nome}${d.descricao ? `: ${d.descricao}` : ''} (${d.nome ?? 'arquivo'}) `);
    if (caso.editavel) {
      const b = el('button', 'secundario pequeno', 'Remover');
      b.type = 'button';
      b.addEventListener('click', () => removerDocumento(d.id, b));
      li.append(b);
    }
    lista.append(li);
  }
  $('doc-tipo').replaceChildren(new Option('Selecione', ''), ...caso.tipos_documento.map((t) => new Option(t.nome, t.id)));

  // Blocos que valem para a categoria do caso.
  for (const b of document.querySelectorAll('[data-bloco]')) {
    const nome = b.dataset.bloco;
    b.hidden = !(caso.blocos.includes(nome) || (nome === 'negativacao' && caso.dados?.negativacao?.existe === true));
  }
  for (const s of document.querySelectorAll('select.sel-doc')) opcoesDeDocumento(s, s.value || pegar(visaoDosCampos(), s.dataset.campo));
  for (const s of document.querySelectorAll('select.sel-doc-cobranca')) opcoesDeDocumento(s, s.value || s.dataset.atual);

  if (preencher) {
    const v = visaoDosCampos();
    for (const c of document.querySelectorAll('[data-campo]')) {
      const valor = pegar(v, c.dataset.campo);
      if (c.type === 'checkbox') c.checked = c.dataset.campo === 'negativacao.ativa' ? valor !== false : valor === true;
      else if (!c.classList.contains('sel-doc')) c.value = valor ?? (c.tagName === 'SELECT' ? c.options[0].value : '');
    }
    $('cobrancas').replaceChildren(...(caso.dados?.cobrancas ?? []).map(linhaDeCobranca));
  }
  for (const c of document.querySelectorAll('#form-dados input, #form-dados select, #form-dados textarea, #form-dados button, #form-doc input, #form-doc select, #form-doc button')) c.disabled = !caso.editavel;
  $('form-doc').hidden = !caso.editavel;
}

// Os campos de protocolo e de consumidor.gov.br ficam achatados na tela.
function visaoDosCampos() {
  const d = caso.dados ?? {};
  return { ...d, protocolo: d.tentativa_previa?.protocolos_operadora?.[0] ?? {}, gov: d.tentativa_previa?.consumidor_gov ?? {} };
}

function coletar() {
  const d = {};
  for (const c of document.querySelectorAll('[data-campo]')) {
    if (c.closest('[data-bloco]')?.hidden) continue;
    por(d, c.dataset.campo, c.type === 'checkbox' ? c.checked : c.value.trim());
  }
  d.cobrancas = [...document.querySelectorAll('#cobrancas .cobranca')].map((linha) => {
    const c = {};
    for (const i of linha.querySelectorAll('[data-c]')) c[i.dataset.c] = i.type === 'checkbox' ? i.checked : i.value.trim();
    return c;
  });
  d.tentativa_previa = { protocolos_operadora: d.protocolo?.numero ? [d.protocolo] : [], consumidor_gov: d.gov?.protocolo ? d.gov : null };
  delete d.protocolo; delete d.gov;
  return d;
}

// ----------------------------------------------------------------- ações
// Remover pede dois cliques: o primeiro só troca o texto do botão.
async function removerDocumento(id, botao) {
  if (botao.dataset.confirmar !== 'sim') {
    botao.dataset.confirmar = 'sim';
    botao.textContent = 'Confirmar a remoção';
    return;
  }
  botao.disabled = true;
  avisar('erro-doc', null);
  try {
    const r = await pedir({ acao: 'remover_documento', id });
    if (r.status !== 200) { botao.disabled = false; return avisar('erro-doc', r.corpo?.erro || ERRO_GERAL); }
    caso = r.corpo;
    desenhar(false);
  } catch (erro) { console.error(erro); botao.disabled = false; avisar('erro-doc', ERRO_GERAL); }
}

async function abrir() {
  const r = await pedir({ acao: 'abrir' });
  if (r.status !== 200) { codigo = null; return false; }
  caso = r.corpo;
  $('entrar').hidden = true;
  $('area').hidden = false;
  desenhar(true);
  return true;
}

function codigoDe(texto) {
  const m = /[0-9a-f]{64}/.exec(String(texto ?? '').toLowerCase());
  return m ? m[0] : null;
}

function ligar() {
  $('entrar').addEventListener('submit', (e) => {
    e.preventDefault();
    comBotao(e.currentTarget, 'erro-entrar', async () => {
      codigo = codigoDe($('campo-link').value);
      if (!codigo || !(await abrir())) return avisar('erro-entrar', 'Não encontramos um caso com esse link. Confira se copiou o link inteiro.');
      history.replaceState(null, '', `#${codigo}`);
    });
  });

  $('mais-cobranca').addEventListener('click', () => $('cobrancas').append(linhaDeCobranca()));

  $('form-doc').addEventListener('submit', (e) => {
    e.preventDefault();
    comBotao(e.currentTarget, 'erro-doc', async () => {
      const arquivo = $('doc-arquivo').files[0];
      const tipo = $('doc-tipo').value;
      if (!tipo) return avisar('erro-doc', 'Escolha o tipo do documento.');
      if (!arquivo) return avisar('erro-doc', 'Escolha o arquivo.');
      const p = await pedir({ acao: 'pedir_envio', tipo, mime: arquivo.type, tamanho: arquivo.size });
      if (p.status !== 200) return avisar('erro-doc', p.corpo?.erro || ERRO_GERAL);
      if (!armazenamento) {
        const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
        armazenamento = createClient(new URL(CONFIG.area).origin, CONFIG.chave, { auth: { persistSession: false } }).storage.from('documentos');
      }
      const envio = await armazenamento.uploadToSignedUrl(p.corpo.caminho, p.corpo.token, arquivo, { contentType: arquivo.type });
      if (envio.error) throw envio.error;
      const r = await pedir({ acao: 'registrar_documento', caminho: p.corpo.caminho, tipo, nome: arquivo.name, data: $('doc-data').value, descricao: $('doc-descricao').value });
      if (r.status !== 200) return avisar('erro-doc', r.corpo?.erro || ERRO_GERAL);
      caso = r.corpo;
      e.target.reset();
      desenhar(false);
    });
  });

  $('form-dados').addEventListener('submit', (e) => {
    e.preventDefault();
    comBotao(e.currentTarget, 'erro-dados', async () => {
      const r = await pedir({ acao: 'salvar', dados: coletar() });
      if (r.status !== 200) return avisar('erro-dados', r.corpo?.erro || ERRO_GERAL);
      caso = r.corpo;
      desenhar(true);
      $('situacao').focus({ preventScroll: true });
      $('situacao').scrollIntoView({ block: 'start' });
    });
  });
}

try {
  ligar();
  codigo = codigoDe(location.hash);
  if (!CONFIG.area) throw new Error('área não configurada');
  if (!codigo || !(await abrir())) {
    if (location.hash.length > 1) avisar('erro-entrar', 'Não encontramos um caso com esse link. Confira se copiou o link inteiro.');
    $('entrar').hidden = false;
  }
  $('carregando').hidden = true;
} catch (erro) {
  console.error(erro);
  $('carregando').hidden = true;
  avisar('erro-geral', ERRO_GERAL);
}
