import './Sidebar.css'

export type Page = 'home' | 'form' | 'requests' | 'request-detail'

type SidebarProps = {
  page: Page
  onNavigate: (page: Page) => void
}

function Sidebar({ page, onNavigate }: SidebarProps) {
  return (
    <aside className="sidebar">
      <div className="app-brand">
        <span className="brand-mark" aria-hidden="true">
          O
        </span>
        <span>Ocean</span>
      </div>
      <nav className="sidebar-nav" aria-label="Menú principal">
        <p className="sidebar-label">Menú</p>
        <button
          className={page === 'home' ? 'nav-item active' : 'nav-item'}
          type="button"
          aria-current={page === 'home' ? 'page' : undefined}
          onClick={() => onNavigate('home')}
        >
          Inicio
        </button>
        <button
          className={page === 'requests' || page === 'request-detail' ? 'nav-item active' : 'nav-item'}
          type="button"
          aria-current={page === 'requests' || page === 'request-detail' ? 'page' : undefined}
          onClick={() => onNavigate('requests')}
        >
          Solicitudes
        </button>
        <button
          className={page === 'form' ? 'nav-item active' : 'nav-item'}
          type="button"
          aria-current={page === 'form' ? 'page' : undefined}
          onClick={() => onNavigate('form')}
        >
          Formulario
        </button>
      </nav>
    </aside>
  )
}

export default Sidebar
