function Stycke({ text, klass }: { text: string; klass: string }) {
  const labelEnd = text.indexOf(': ')
  if (labelEnd === -1) return <p className={klass}>{text}</p>

  return (
    <p className={klass}>
      <strong className="font-semibold text-slate-900 dark:text-white">
        {text.slice(0, labelEnd + 1)}
      </strong>
      {text.slice(labelEnd + 1)}
    </p>
  )
}

/** Källans text, oförändrad. Flera stycken får sin inledande etikett i fetstil. */
export default function HandelseText({ content, klass }: { content: string; klass: string }) {
  const stycken = content.split('\n\n')
  if (stycken.length === 1) return <p className={klass}>{content}</p>

  return (
    <div className="space-y-3">
      {stycken.map((p, i) => (
        <Stycke key={i} text={p} klass={klass} />
      ))}
    </div>
  )
}
