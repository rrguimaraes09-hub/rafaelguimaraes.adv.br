// Tela do painel. Todo dado vai para a página por textContent, nunca como HTML.
import CONFIG from './config.mjs';
import MODO from './modo.mjs';
import { criarDemo, criarReal } from './dados.mjs';
import { ETAPAS, ROTULO_CATEGORIA, ROTULO_RECUSA, ROTULO_SITUACAO, ROTULO_DOCUMENTO, linhasDaTriagem, indicadores, descreverRespostas, dataBR, diasDesde, nomeOperadora } from './logica.mjs';

const $ = (id) => document.getElementById(id);
const el = (tag, classe, texto) => { const e = document.createElement(tag); if (classe) e.className = classe; if (texto !== undefined) e.textContent = texto; return e; };
const demo = MODO.demo || new URLSearchParams(location.search).has('demo');

let fonte = null;
let casos = [];
let aberto = null;

function tela(id) {
  for (const t of ['carregando', 'tela-login', 'tela-sem-acesso', 'tela-painel']) $(t).hidden = t !== id;
  $('topo-acoes').hidden = id !== 'tela-painel';
}

function falha(erro, onde = 'erro-geral') {
  console.error(erro);
  $(onde).textContent = 'Não foi possível concluir. Verifique a conexão e tente de novo.';
  $(onde).hidden = false;
}

const quando = (iso) => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const haDias = (iso) => { const d = diasDesde(iso); return d === null ? '' : d === 0 ? 'hoje' : d === 1 ? 'há 1 dia' : `há ${d} dias`; };
const rotuloOperadora = (c) => nomeOperadora(c.operadora, c.dados?.caso?.operadora_outra);

// ----------------------------------------------------------------- quadro
function desenhar(recusas) {
  const ind = indicadores(casos, recusas);
  const caixa = $('indicadores');
  caixa.replaceChildren();
  for (const [n, r] of [
    [ind.ativos, 'casos em andamento'],
    [ind.porEtapa.triagem, 'na triagem'],
    [ind.entradasPeriodo, `entradas em ${ind.dias} dias`],
    [ind.taxaRecusa === null ? 'sem dados' : `${ind.taxaRecusa}%`, `recusados na entrada em ${ind.dias} dias`],
  ]) {
    const d = el('div', 'indicador');
    d.append(el('div', 'n', String(n)), el('div', 'r', r));
    caixa.append(d);
  }
  const lista = $('motivos');
  lista.replaceChildren();
  if (!ind.motivos.length) lista.append(el('li', null, 'Nenhuma recusa no período.'));
  for (const [cod, n] of ind.motivos) {
    const li = el('li');
    li.append(el('span', null, ROTULO_RECUSA[cod] ?? cod), el('strong', null, String(n)));
    lista.append(li);
  }

  const quadro = $('kanban');
  quadro.replaceChildren();
  for (const etapa of ETAPAS) {
    const daEtapa = casos.filter((c) => c.etapa_kanban === etapa);
    const col = el('section', daEtapa.length ? 'coluna' : 'coluna vazia');
    const h = el('h2', null, etapa);
    h.append(el('span', null, String(daEtapa.length)));
    col.append(h);
    if (!daEtapa.length) col.append(el('p', 'sem-casos', 'Nenhum caso.'));
    for (const c of daEtapa) {
      const b = el('button', 'cartao');
      b.type = 'button';
      b.append(
        el('span', 'nome', c.nome),
        el('span', 'linha2', ROTULO_CATEGORIA[c.categoria] ?? c.categoria),
        el('span', 'linha3', `${rotuloOperadora(c)} · ${c.cidade}/${c.uf} · ${haDias(c.criado_em)}`),
        el('span', 'sit', ROTULO_SITUACAO[c.situacao] ?? c.situacao),
      );
      b.addEventListener('click', () => abrir(c.id));
      col.append(b);
    }
    quadro.append(col);
  }
}

async function carregar() {
  $('erro-geral').hidden = true;
  const [lista, recusas] = await Promise.all([fonte.casos(), fonte.recusas()]);
  casos = lista;
  desenhar(recusas);
}

// ----------------------------------------------------------------- detalhe
function pares(dl, linhas) {
  dl.replaceChildren();
  for (const [t, v] of linhas) dl.append(el('dt', null, t), el('dd', null, v));
}

async function abrir(id) {
  const c = casos.find((x) => x.id === id);
  if (!c) return;
  aberto = c;
  $('d-erro').hidden = true;
  $('d-nome').textContent = c.nome;
  $('d-sub').textContent = `${ROTULO_CATEGORIA[c.categoria] ?? c.categoria} · ${rotuloOperadora(c)} · ${ROTULO_SITUACAO[c.situacao] ?? c.situacao}`;
  pares($('d-contato'), [['E-mail', c.email], ['Telefone', c.telefone], ['Cidade', `${c.cidade}/${c.uf}`]]);
  pares($('d-respostas'), descreverRespostas(c.dados));
  pares($('d-registro'), [
    ['Entrada', quando(c.criado_em)],
    ['Consentimento', `${quando(c.consentimento_em)}, termo versão ${c.consentimento_versao}`],
    ['Origem', c.origem || 'não informada'],
    ['Regras', dataBR(c.versao_regras) || c.versao_regras],
  ]);
  const sel = $('d-etapa');
  sel.replaceChildren(...ETAPAS.map((e) => { const o = el('option', null, e); o.value = e; o.selected = e === c.etapa_kanban; return o; }));
  $('d-nota').value = '';
  $('d-confirma').hidden = true;
  $('d-link-caixa').hidden = true;
  const linhas = linhasDaTriagem(c.triagem);
  $('d-triagem').replaceChildren(...(linhas.length ? linhas : ['Sem apontamentos além da entrada.']).map((t) => el('li', null, t)));
  if (!$('detalhe').open) $('detalhe').showModal();
  await Promise.all([historico(), documentos()]);
}

async function documentos() {
  const ul = $('d-docs');
  ul.replaceChildren(el('li', null, 'Carregando.'));
  try {
    const docs = await fonte.documentos(aberto.id);
    ul.replaceChildren();
    if (!docs.length) ul.append(el('li', null, 'Nenhum documento enviado.'));
    for (const d of docs) {
      const li = el('li', null, `${ROTULO_DOCUMENTO[d.tipo] ?? d.tipo}${d.descricao ? `: ${d.descricao}` : ''} (${d.nome_original ?? 'arquivo'})`);
      if (d.caminho) {
        const b = el('button', 'secundario', 'Abrir');
        b.type = 'button';
        b.addEventListener('click', async () => { try { window.open(await fonte.linkDoDocumento(d.caminho), '_blank', 'noopener'); } catch (erro) { falha(erro, 'd-erro'); } });
        li.append(b);
      }
      ul.append(li);
    }
  } catch (erro) { ul.replaceChildren(); falha(erro, 'd-erro'); }
}

async function historico() {
  const ul = $('d-historico');
  ul.replaceChildren(el('li', null, 'Carregando.'));
  try {
    const eventos = await fonte.eventos(aberto.id);
    ul.replaceChildren();
    if (!eventos.length) ul.append(el('li', null, 'Sem registros além da entrada.'));
    for (const e of eventos) {
      const li = el('li');
      const ROTULO_EVENTO = { cliente_salvou: 'O cliente salvou os dados', cliente_enviou_documento: 'O cliente enviou um documento', cliente_removeu_documento: 'O cliente removeu um documento', novo_link: 'Novo link gerado para o cliente' };
      const texto = e.tipo === 'etapa' ? `Movido de "${e.detalhe?.de}" para "${e.detalhe?.para}"` : e.tipo === 'nota' ? e.detalhe?.texto ?? '' : ROTULO_EVENTO[e.tipo] ?? e.tipo;
      li.append(el('time', null, quando(e.quando)), el('span', null, texto));
      ul.append(li);
    }
  } catch (erro) { ul.replaceChildren(); falha(erro, 'd-erro'); }
}

async function comBotao(form, acao) {
  const botao = form.querySelector('button[type="submit"]');
  botao.disabled = true;
  $('d-erro').hidden = true;
  try { await acao(); } catch (erro) { falha(erro, 'd-erro'); } finally { botao.disabled = false; }
}

// ----------------------------------------------------------------- ligações
function ligar() {
  $('d-fechar').addEventListener('click', () => $('detalhe').close());
  $('atualizar').addEventListener('click', () => carregar().catch(falha));
  for (const b of ['sair', 'sair-2']) $(b).addEventListener('click', async () => { await fonte.sair(); location.href = './'; });

  $('form-mover').addEventListener('submit', (e) => {
    e.preventDefault();
    const para = $('d-etapa').value;
    if (!aberto || para === aberto.etapa_kanban) return;
    comBotao(e.currentTarget, async () => { await fonte.mover(aberto, para); await carregar(); await abrir(aberto.id); });
  });

  $('d-novo-link').addEventListener('click', async (e) => {
    if (!aberto) return;
    e.currentTarget.disabled = true;
    $('d-erro').hidden = true;
    try {
      const codigo = await fonte.novoLink(aberto);
      $('d-link').value = `${CONFIG.areaDoCliente || new URL('../area.html', location.href).href}#${codigo}`;
      $('d-link-caixa').hidden = false;
      $('d-link').select();
      await historico();
    } catch (erro) { falha(erro, 'd-erro'); } finally { e.currentTarget.disabled = false; }
  });
  $('d-copiar').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText($('d-link').value); $('d-copiar').textContent = 'Copiado'; } catch { $('d-link').select(); }
  });

  // Apagar pede confirmação na própria tela, em dois cliques.
  $('d-apagar').addEventListener('click', () => { $('d-confirma').hidden = false; $('d-apagar-nao').focus(); });
  $('d-apagar-nao').addEventListener('click', () => { $('d-confirma').hidden = true; });
  $('d-apagar-sim').addEventListener('click', async (e) => {
    if (!aberto) return;
    e.currentTarget.disabled = true;
    $('d-erro').hidden = true;
    try { await fonte.apagar(aberto); $('detalhe').close(); aberto = null; await carregar(); } catch (erro) { falha(erro, 'd-erro'); } finally { e.currentTarget.disabled = false; }
  });

  $('form-nota').addEventListener('submit', (e) => {
    e.preventDefault();
    const texto = $('d-nota').value.trim();
    if (!aberto || !texto) return;
    comBotao(e.currentTarget, async () => { await fonte.anotar(aberto.id, texto); $('d-nota').value = ''; await historico(); });
  });

  $('form-login').addEventListener('submit', async (e) => {
    e.preventDefault();
    const botao = e.currentTarget.querySelector('button');
    botao.disabled = true;
    $('erro-login').hidden = true;
    try {
      await fonte.entrar($('login-email').value.trim(), $('login-senha').value);
      $('login-senha').value = '';
      await iniciar();
    } catch (erro) {
      console.error(erro);
      $('erro-login').textContent = 'E-mail ou senha incorretos.';
      $('erro-login').hidden = false;
    } finally { botao.disabled = false; }
  });

  // Ao voltar para a aba, busca de novo os casos.
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('tela-painel').hidden && !$('detalhe').open) carregar().catch(falha); });
}

async function iniciar() {
  const usuario = await fonte.usuario();
  if (!usuario) return tela('tela-login');
  if (!(await fonte.ehAdmin())) return tela('tela-sem-acesso');
  $('usuario').textContent = usuario.email ?? '';
  $('faixa-demo').hidden = fonte.modo !== 'demo';
  // Na cópia só de demonstração não há painel de verdade para onde ir.
  if (MODO.demo) { $('sair').hidden = true; $('faixa-demo').querySelector('a').hidden = true; }
  await carregar();
  tela('tela-painel');
}

try {
  fonte = demo ? criarDemo() : await criarReal(CONFIG);
  ligar();
  await iniciar();
} catch (erro) {
  $('carregando').hidden = true;
  falha(erro);
}
