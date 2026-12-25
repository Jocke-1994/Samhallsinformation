/** Rubriken överst på en flik i bottenmenyn. Har ingen tillbakapil. */
export default function Flikhuvud({ titel, undertitel }: { titel: string; undertitel: string }) {
  return (
    <header className="sticky top-0 z-10 min-h-[60px] px-4 py-2 flex flex-col justify-center border-b border-slate-200 not-dark:bg-white dark:bg-slate-900">
      <h1 className="text-lg font-bold leading-tight">{titel}</h1>
      <p className="text-xs text-slate-600">{undertitel}</p>
    </header>
  )
}
