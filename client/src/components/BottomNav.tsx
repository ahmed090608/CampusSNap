import { NavLink } from 'react-router-dom';

const items = [
  { to: '/', icon: '🏠', label: 'Home' },
  { to: '/search', icon: '🔍', label: 'Search' },
  { to: '/camera', icon: '➕', label: 'Add', fab: true },
  { to: '/messages', icon: '💬', label: 'Chats' },
  { to: '/profile', icon: '👤', label: 'Profile' },
];

export default function BottomNav() {
  return (
    <nav className="bottomnav">
      {items.map(i => (
        <NavLink key={i.to} to={i.to} end={i.to === '/'} className={({ isActive }) =>
          `nav-item${isActive ? ' active' : ''}${i.fab ? ' fab' : ''}`}>
          <span className="nav-icon">{i.icon}</span>
          <span className="nav-label">{i.label}</span>
        </NavLink>
      ))}
    </nav>
  );
}
