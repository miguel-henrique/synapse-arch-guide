import './ThemeToggle.css';
import { useTheme } from '../hooks/useTheme';

export default function ThemeToggle({ floating = false }: { floating?: boolean }) {
  const { theme, toggle } = useTheme();
  const light = theme === 'light';
  return (
    <button
      className={`theme-toggle ${floating ? 'theme-toggle--floating' : ''}`}
      onClick={toggle}
      role="switch"
      aria-checked={light}
      aria-label={light ? 'Switch to dark mode' : 'Switch to light mode'}
      title={light ? 'Switch to dark mode' : 'Switch to light mode'}
    >
      <span className="theme-toggle__track">
        <span className="theme-toggle__icon theme-toggle__icon--sun">☀</span>
        <span className="theme-toggle__icon theme-toggle__icon--moon">☾</span>
        <span className="theme-toggle__thumb" />
      </span>
    </button>
  );
}
