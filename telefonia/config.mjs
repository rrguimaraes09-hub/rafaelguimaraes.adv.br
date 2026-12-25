// Para onde o formulário envia os dados.
// funcao: endereço da Edge Function "entrada" (https://<ref>.supabase.co/functions/v1/entrada).
//         Vazio = modo de teste: nada é enviado nem guardado.
// chave:  chave publicável do projeto (sb_publishable_...). Pode ficar no site; não dá acesso a dado nenhum.
// Desde 21/12/2026 o formulário local grava no banco do projeto acoes-telefonia.
export default {
  funcao: 'https://letwvmzhfdibnrqpqggf.supabase.co/functions/v1/entrada',
  area: 'https://letwvmzhfdibnrqpqggf.supabase.co/functions/v1/area',
  chave: 'sb_publishable_cimG6ph5AimokMhIxPhCHQ_mCi0407f',
};
