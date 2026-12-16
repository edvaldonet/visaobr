import { useState } from 'react'
import { Upload, X } from 'lucide-react'
import { api } from '../api'

interface Props {
  currentUser: string
  quarter: string
  onClose: () => void
  onDone: () => void
  onToast: (msg: string, kind?: 'info' | 'warn' | 'error') => void
}

export function BatchImport({ currentUser, quarter, onClose, onDone, onToast }: Props) {
  const [text, setText] = useState('')
  const [origin, setOrigin] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    if (!text.trim()) {
      onToast('Cole ao menos uma linha', 'warn')
      return
    }
    setBusy(true)
    try {
      const res = await api.importBatch(text, origin, currentUser || null, quarter)
      onToast(`${res.imported} ideia(s) importada(s) em Ideias/Problemas`)
      onDone()
      onClose()
    } catch (e) {
      onToast((e as Error).message, 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/70 p-3 sm:p-8" onClick={onClose}>
      <div className="w-full max-w-2xl rounded-2xl border border-line bg-panel p-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <Upload size={16} /> Ideias em lote
          </h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-200">
            <X size={18} />
          </button>
        </div>
        <p className="mt-1 text-[11px] text-slate-400">
          Cole ~50 linhas: <code>título — problema</code> ou só o título. Também aceita <code>|</code>, <code>;</code> e
          colunas de planilha (tab). Nenhuma ideia é excluída: tudo entra em Ideias/Problemas com ID rastreável e texto
          original imutável.
        </p>
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-[11px] text-slate-400">Origem/autor do lote</label>
            <input
              value={origin}
              onChange={(e) => setOrigin(e.target.value)}
              placeholder="Ex.: Reunião de time / Fulano"
              className="w-full rounded-lg border border-line bg-panel2 px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-cyan-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-slate-400">Data do lote</label>
            <input
              type="date"
              defaultValue={new Date().toISOString().slice(0, 10)}
              className="w-full rounded-lg border border-line bg-panel2 px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-cyan-500"
            />
          </div>
        </div>
        <textarea
          rows={10}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={'Hardening de consoles — consoles sem MFA\nDashboard de capacidade | falta visão por cluster\nAutomatizar relatórios em planilha'}
          className="mt-3 w-full rounded-lg border border-line bg-panel2 px-2.5 py-2 font-mono text-xs text-slate-100 outline-none focus:border-cyan-500"
        />
        <div className="mt-3 flex justify-end gap-2">
          <button onClick={onClose} className="rounded-lg border border-line px-3 py-1.5 text-xs text-slate-300">
            Cancelar
          </button>
          <button
            onClick={submit}
            disabled={busy}
            className="rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-cyan-400 disabled:opacity-50"
          >
            {busy ? 'Importando...' : 'Importar ideias'}
          </button>
        </div>
      </div>
    </div>
  )
}
