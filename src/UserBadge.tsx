/** Iniciais (até 2) a partir do nome: "Maria da Silva" -> "MS". */
function initials(name: string) {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter((p) => p.length > 2 || /^[A-ZÀ-Ý]/.test(p)) // ignora "da", "de", "do"…
  const list = parts.length ? parts : name.trim().split(/\s+/)
  const first = list[0]?.[0] ?? '?'
  const last = list.length > 1 ? list[list.length - 1][0] : ''
  return (first + last).toUpperCase()
}

export default function UserBadge({ name }: { name: string }) {
  return (
    <div className="user-badge" title={name}>
      <span className="user-avatar" aria-hidden="true">
        {initials(name)}
      </span>
      <span className="user-text">
        <span className="user-role">Avaliador(a)</span>
        <span className="user-name">{name}</span>
      </span>
    </div>
  )
}
