import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useState, type KeyboardEvent } from 'react'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, GripVertical } from 'lucide-react'

type Item = { id: number; content: string; label: string; score: number | null }

type Props = {
  ementas: Item[]
  initialOrder: number[]
  alreadySaved: boolean
  onChange: (ids: number[]) => void
  onBack: () => void
  onSave: (ids: number[]) => Promise<void>
}

export default function RankingStep({ ementas, initialOrder, alreadySaved, onChange, onBack, onSave }: Props) {
  const byId = new Map(ementas.map((e) => [e.id, e]))
  const [order, setOrder] = useState<number[]>(() => {
    // Garante que a ordem contém exatamente as ementas atuais.
    const valid = initialOrder.filter((id) => byId.has(id))
    return [...valid, ...ementas.map((e) => e.id).filter((id) => !valid.includes(id))]
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const update = (next: number[]) => {
    setOrder(next)
    onChange(next)
  }

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    update(arrayMove(order, order.indexOf(Number(active.id)), order.indexOf(Number(over.id))))
  }

  const move = (index: number, dir: -1 | 1) => {
    const target = index + dir
    if (target < 0 || target >= order.length) return
    update(arrayMove(order, index, target))
  }

  const save = async () => {
    setSaving(true)
    setError(null)
    try {
      await onSave(order)
    } catch (err) {
      setError((err as Error).message)
      setSaving(false)
    }
  }

  return (
    <>
      <div className="ranking">
        <header className="ranking-head">
          <span className="eyebrow">Ranking final</span>
          <h3>Ordene as ementas da melhor para a pior</h3>
          <p className="muted small">
            Arraste os cartões (ou use as setas). Com o teclado: foque um cartão, aperte espaço, mova com ↑ ↓ e
            aperte espaço de novo.
          </p>
        </header>

        <div className="rank-edge best">▲ Melhor</div>
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={order} strategy={verticalListSortingStrategy}>
            <ol className="rank-list">
              {order.map((id, i) => (
                <RankItem
                  key={id}
                  item={byId.get(id)!}
                  position={i + 1}
                  isFirst={i === 0}
                  isLast={i === order.length - 1}
                  onMove={(dir) => move(i, dir)}
                />
              ))}
            </ol>
          </SortableContext>
        </DndContext>
        <div className="rank-edge worst">▼ Pior</div>
      </div>

      <footer className="save-bar">
        <button className="btn" onClick={onBack}>
          <ArrowLeft size={16} strokeWidth={2} aria-hidden="true" />
          Voltar às avaliações
        </button>
        {error && <span className="error-text">{error}</span>}
        <div className="spacer" />
        <button className="btn primary" onClick={save} disabled={saving}>
          {saving ? 'Salvando…' : alreadySaved ? 'Atualizar ranking e continuar' : 'Salvar ranking e ir ao próximo'}
          <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />
        </button>
      </footer>
    </>
  )
}

// Impede que Enter/Espaço em botões internos ativem o arraste por teclado do cartão.
const stopKeys = (e: KeyboardEvent) => e.stopPropagation()

function RankItem({
  item,
  position,
  isFirst,
  isLast,
  onMove,
}: {
  item: Item
  position: number
  isFirst: boolean
  isLast: boolean
  onMove: (dir: -1 | 1) => void
}) {
  const [open, setOpen] = useState(false)
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id })

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`rank-item${isDragging ? ' dragging' : ''}`}
      {...attributes}
      {...listeners}
      aria-roledescription="item ordenável"
      aria-label={`${position}º lugar: ${item.label}`}
    >
      <span className="rank-pos">{position}º</span>
      <span className="rank-handle" aria-hidden="true">
        <GripVertical size={18} strokeWidth={1.8} />
      </span>
      <div className="rank-body">
        <div className="rank-title">
          <strong>{item.label}</strong>
          {item.score != null && (
            <span className="stat-pill rank" title="Média das notas que você deu na avaliação">
              sua média {item.score.toFixed(1)}
            </span>
          )}
        </div>
        <p className={`rank-text${open ? '' : ' clamped'}`}>{item.content}</p>
        <button
          className="btn link small"
          onKeyDown={stopKeys}
          onClick={() => setOpen((x) => !x)}
        >
          {open ? 'Mostrar menos' : 'Ler ementa completa'}
        </button>
      </div>
      <div className="rank-arrows">
        <button className="btn icon" onKeyDown={stopKeys} disabled={isFirst} onClick={() => onMove(-1)} aria-label="Subir">
          <ArrowUp size={16} strokeWidth={2} aria-hidden="true" />
        </button>
        <button className="btn icon" onKeyDown={stopKeys} disabled={isLast} onClick={() => onMove(1)} aria-label="Descer">
          <ArrowDown size={16} strokeWidth={2} aria-hidden="true" />
        </button>
      </div>
    </li>
  )
}
