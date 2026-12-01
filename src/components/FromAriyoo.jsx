// "from Ariyoo": TwoTickets is made by Ariyoo, the company behind Wayfare and the Ariyoo app.
export function FromAriyoo({ className = '' }) {
  return (
    <p className={`from-ariyoo ${className}`.trim()} aria-label="TwoTickets is from Ariyoo">
      <span className="from-ariyoo-word" aria-hidden="true">from</span>
      <span className="from-ariyoo-tile" aria-hidden="true">
        <img src="/ariyoo-logo.png" width="16" height="16" alt="" />
      </span>
      <span className="from-ariyoo-name" aria-hidden="true">Ariyoo</span>
    </p>
  )
}
