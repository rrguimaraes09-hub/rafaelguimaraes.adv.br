// Formulário de entrada. Quem decide a triagem é o servidor (Edge Function "entrada").
// Sem endereço configurado em config.mjs, a página entra em modo de teste: roda a mesma
// função de recebimento aqui no navegador e não envia nem guarda nada.
import CONFIG from './config.mjs';

const $ = (id) => document.getElementById(id);
const marcado = (nome) => document.querySelector(`input[name="${nome}"]:checked`)?.value ?? null;

const UFS = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'];

// Como cada categoria aparece para o cliente, em linguagem comum.
const ROTULO_CATEGORIA = {
  servico_nao_contratado: 'Estão me cobrando por serviço ou pacote que não contratei',
  cancelamento_ignorado: 'Pedi o cancelamento e continuam me cobrando',
  portabilidade_falha: 'Troquei de operadora e a linha parou ou passei a ser cobrado pelas duas',
  suspensao_indevida: 'Minha linha foi suspensa ou bloqueada sem motivo',
  negativacao_indevida: 'A operadora negativou meu nome por dívida que não existe',
};
const CATEGORIAS_COM_VALOR = ['servico_nao_contratado', 'cancelamento_ignorado', 'portabilidade_falha'];
const ERRO_GERAL = 'Não foi possível concluir agora. Tente de novo em alguns minutos.';

const modoTeste = !CONFIG.funcao;
const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
let publico = null;
let enviarLocal = null;

// ----------------------------------------------------------------- envio
async function enviar(corpo) {
  if (!modoTeste) {
    const r = await fetch(CONFIG.funcao, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(CONFIG.chave ? { apikey: CONFIG.chave } : {}) },
      body: JSON.stringify(corpo),
    });
    return { status: r.status, corpo: await r.json().catch(() => ({})) };
  }
  if (!enviarLocal) {
    const [{ tratarEntrada }, { semComentarios }] = await Promise.all([import('../src/entrada.mjs'), import('../src/util.mjs')]);
    const ler = (nome) => fetch(`../config/${nome}.json`).then((r) => r.json()).then(semComentarios);
    const cfg = { regras: await ler('regras'), categorias: await ler('categorias') };
    const deps = { agora: () => new Date().toISOString(), recentes: async () => 0, gravarCaso: async () => {}, gravarRecusa: async () => {} };
    enviarLocal = (c) => tratarEntrada(c, cfg, hoje, deps);
  }
  return enviarLocal(corpo);
}

// ----------------------------------------------------------------- tela
function mostrar(id, foco = true) {
  for (const s of ['etapa-consentimento', 'etapa-perguntas', 'resultado-recusa', 'etapa-contato', 'confirmacao']) $(s).hidden = s !== id;
  if (foco) { $(id).focus({ preventScroll: true }); $(id).scrollIntoView({ block: 'start' }); }
}

function opcao(select, valor, texto) {
  const o = document.createElement('option');
  o.value = valor; o.textContent = texto;
  select.append(o);
}

function montar() {
  opcao($('uf'), '', 'Selecione');
  for (const uf of UFS) opcao($('uf'), uf, uf);

  opcao($('operadora'), '', 'Selecione');
  for (const op of publico.operadoras) opcao($('operadora'), op.id, op.nome);
  opcao($('operadora'), 'outra', 'Outra');

  const grupo = $('categorias');
  for (const [id, texto] of [...publico.categorias.map((c) => [c, ROTULO_CATEGORIA[c] ?? c]), ['outra', 'Nenhuma dessas situações']]) {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'radio'; input.name = 'categoria'; input.value = id; input.required = true;
    const span = document.createElement('span');
    span.textContent = texto;
    label.append(input, span);
    grupo.append(label);
  }
  $('data-fato').max = hoje;
  // Quem vem de um cartão da página inicial já chega com a situação marcada.
  const tipo = new URLSearchParams(location.search).get('tipo');
  const marcada = tipo && grupo.querySelector(`input[value="${CSS.escape(tipo)}"]`);
  if (marcada) { marcada.checked = true; $('campo-valores').hidden = !CATEGORIAS_COM_VALOR.includes(tipo); }
  $('aviso-teste').hidden = !modoTeste;

  $('operadora').addEventListener('change', () => { $('campo-operadora-outra').hidden = $('operadora').value !== 'outra'; });
  grupo.addEventListener('change', () => { $('campo-valores').hidden = !CATEGORIAS_COM_VALOR.includes(marcado('categoria')); });
  for (const r of document.querySelectorAll('input[name="negativado"]')) {
    r.addEventListener('change', () => { $('campo-credor').hidden = marcado('negativado') !== 'sim'; });
  }
}

function respostas() {
  const categoria = marcado('categoria');
  const operadora = $('operadora').value;
  const negativado = marcado('negativado') === 'sim';
  const r = {
    cliente: { endereco: { uf: $('uf').value } },
    caso: { categoria, operadora, operadora_outra: operadora === 'outra' ? $('operadora-outra').value.trim() : null, data_fato: $('data-fato').value },
    debito_cedido: marcado('cedido'),
    negativacoes_anteriores: marcado('anteriores'),
    acao_anterior: marcado('acao') === 'sim',
    negativacao: { existe: negativado, credor: negativado ? $('credor').value.trim() : null },
  };
  if (CATEGORIAS_COM_VALOR.includes(categoria)) r.estimativa = { pago: $('valor-pago').value, em_aberto: $('valor-aberto').value };
  return r;
}

function faltando() {
  const falta = [];
  if (!$('uf').value) falta.push('o estado onde você mora');
  if (!$('operadora').value) falta.push('a operadora');
  if ($('operadora').value === 'outra' && !$('operadora-outra').value.trim()) falta.push('o nome da operadora');
  if (!marcado('categoria')) falta.push('o que aconteceu');
  const data = $('data-fato').value;
  if (!data) falta.push('a data em que o problema começou');
  else if (data > hoje) falta.push('uma data que não seja futura');
  if (!marcado('negativado')) falta.push('se houve negativação');
  if (marcado('negativado') === 'sim' && !$('credor').value.trim()) falta.push('a empresa credora que aparece no extrato');
  if (!marcado('cedido')) falta.push('se a dívida foi transferida a outra empresa');
  if (!marcado('anteriores')) falta.push('se há outra anotação em seu nome');
  if (!marcado('acao')) falta.push('se já existe ação sobre o problema');
  return falta;
}

function avisar(id, texto) {
  $(id).textContent = texto ?? '';
  $(id).hidden = !texto;
}

// Envia uma etapa com o botão travado; devolve a resposta ou null se houve erro (já avisado na tela).
async function enviarEtapa(form, idAviso, corpo) {
  const botao = form.querySelector('button[type="submit"]');
  botao.disabled = true;
  try {
    const r = await enviar({ consentimento: $('consentimento').checked, site: $('site').value, origem: new URLSearchParams(location.search).get('origem'), ...corpo });
    if (r.status === 200) return r.corpo;
    avisar(idAviso, r.corpo?.erro || ERRO_GERAL);
  } catch (erro) {
    console.error('Falha no envio:', erro);
    avisar(idAviso, ERRO_GERAL);
  } finally {
    botao.disabled = false;
  }
  return null;
}

function ligar() {
  $('etapa-consentimento').addEventListener('submit', (e) => {
    e.preventDefault();
    const ok = $('consentimento').checked;
    $('erro-consentimento').hidden = ok;
    if (ok) mostrar('etapa-perguntas');
  });

  $('etapa-perguntas').addEventListener('submit', async (e) => {
    e.preventDefault();
    const falta = faltando();
    if (falta.length) return avisar('erro-perguntas', `Falta informar: ${falta.join('; ')}.`);
    avisar('erro-perguntas', null);
    const r = await enviarEtapa(e.currentTarget, 'erro-perguntas', { etapa: 'perguntas', respostas: respostas() });
    if (!r) return;
    if (!r.segue) {
      $('texto-recusa').textContent = r.mensagem;
      return mostrar('resultado-recusa');
    }
    const ul = $('lista-documentos');
    ul.replaceChildren(...(r.documentos ?? []).map((d) => { const li = document.createElement('li'); li.textContent = d; return li; }));
    mostrar('etapa-contato');
  });

  $('refazer').addEventListener('click', () => mostrar('etapa-perguntas'));

  $('etapa-contato').addEventListener('submit', async (e) => {
    e.preventDefault();
    avisar('erro-contato', null);
    const contato = { nome: $('nome').value, email: $('email').value, telefone: $('telefone').value, cidade: $('cidade').value };
    const r = await enviarEtapa(e.currentTarget, 'erro-contato', { etapa: 'contato', respostas: respostas(), contato });
    if (!r) return;
    if (!r.segue) {
      $('texto-recusa').textContent = r.mensagem;
      return mostrar('resultado-recusa');
    }
    // Com o código do caso, a confirmação já entrega o link privado da área do cliente.
    const temLink = !modoTeste && typeof r.codigo === 'string';
    $('bloco-link').hidden = !temLink;
    $('sem-link').hidden = temLink;
    if (temLink) {
      const link = new URL(`area.html#${r.codigo}`, location.href).href;
      $('link-area').href = link;
      $('texto-link').textContent = link;
    }
    mostrar('confirmacao');
  });
}

try {
  const r = await fetch('publico.json');
  if (!r.ok) throw new Error('publico.json');
  publico = await r.json();
  montar();
  ligar();
  $('carregando').hidden = true;
  mostrar('etapa-consentimento', false);
} catch (erro) {
  $('carregando').hidden = true;
  $('erro-carga').hidden = false;
  console.error('Falha ao carregar o formulário:', erro);
}
