import type { MouseEvent, ReactNode } from 'react';

// Link para uma seção da mesma página. Uma âncora comum cria uma entrada nova no histórico, sem o estado da navegação,
// e as telas que dependem dele (o resultado da simulação e o formulário em revisão) perderiam os dados.
// Por isso o salto é feito aqui, sem navegar: rola até a seção e leva o foco para ela.
export function LinkParaSecao({ alvo, className, children }: { alvo: string; className?: string; children: ReactNode }) {
  function irParaSecao(evento: MouseEvent<HTMLAnchorElement>) {
    evento.preventDefault();
    const secao = document.getElementById(alvo);
    secao?.scrollIntoView({ block: 'start' });
    secao?.focus({ preventScroll: true });
  }

  return <a href={`#${alvo}`} onClick={irParaSecao} className={className}>{children}</a>;
}
