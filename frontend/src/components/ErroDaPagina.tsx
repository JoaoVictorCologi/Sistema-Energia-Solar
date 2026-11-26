import { useTituloDaPagina } from '../hooks/useTituloDaPagina.ts';

// Falha inesperada ao montar uma tela, ou ao baixar o código dela depois de uma atualização do site: no lugar da tela
// técnica do roteador, uma mensagem e o caminho de volta. Recarregar busca a versão nova do site.
export function ErroDaPagina() {
  useTituloDaPagina('Algo deu errado — Don Energy');

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col items-start gap-5 px-6 py-20">
      <h1 className="font-heading text-3xl font-medium text-brand-blue">Algo deu errado nesta página</h1>
      <p>Recarregue a página. Se o problema continuar, volte ao início e tente de novo mais tarde.</p>
      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={() => window.location.reload()} className="inline-flex min-h-11 items-center rounded-md bg-brand-orange px-5 font-semibold text-brand-ink">
          Recarregar
        </button>
        <a href="/" className="inline-flex min-h-11 items-center px-2 font-semibold text-brand-blue underline underline-offset-4">Voltar ao início</a>
      </div>
    </main>
  );
}
