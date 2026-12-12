import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Simulador Futebol 70s/00s - Edição Clássica",
  description: "Simulador histórico de futebol brasileiro e mundial",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt-BR">
      <body className="min-h-screen flex flex-col">
        <header className="elifoot-box px-4 py-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <span className="text-[#ffd700] font-bold text-lg tracking-wide">
              ⚽ ELIFOOT HISTÓRICO 70/00
            </span>
            <span className="bg-[#004d00] border border-[#90ee90] px-2 py-0.5 text-xs text-[#ffd700] font-bold">
              TEMPORADA 2000 • 1º SEMESTRE
            </span>
          </div>
          <nav className="flex flex-wrap gap-2 text-xs">
            <a href="/" className="elifoot-btn">Rodadas & Tabelas</a>
            <a href="/clubes" className="elifoot-btn">Clubes</a>
            <a href="/atletas" className="elifoot-btn">Banco de Atletas</a>
            <a href="/excel" className="elifoot-btn">Importar Excel (70s)</a>
            <a href="/tecnicos" className="elifoot-btn">Técnicos</a>
            <a href="/virada" className="elifoot-btn">Virada de Ano</a>
          </nav>
        </header>
        <main className="flex-1 p-3 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </body>
    </html>
  );
}
