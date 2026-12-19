// Symbole aus dem Design (stroke = currentColor)
const S = ({ size = 20, width = 2.2, children }) => (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth={width} strokeLinecap="round" strokeLinejoin="round">{children}</svg>
)

export const IconSun = () => (
    <S><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></S>
)
export const IconMoon = () => <S><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></S>
export const IconBack = () => <S width={2.4}><path d="M15 18l-6-6 6-6" /></S>
export const IconPause = () => <S size={18} width={2.6}><path d="M9 6v12M15 6v12" /></S>
export const IconCheck = ({ size = 16, width = 3 }) => <S size={size} width={width}><path d="M5 12l5 5 9-10" /></S>
export const IconX = ({ size = 48, width = 3 }) => <S size={size} width={width}><path d="M6 6l12 12M18 6L6 18" /></S>
export const IconPen = ({ size = 14, width = 2.6 }) => <S size={size} width={width}><path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" /></S>

/** Hell/Dunkel-Schalter oben rechts (jeder Screen) */
export function ThemeBtn({ light, onToggle, className = '' }) {
    return (
        <button type="button" className={`ug-b ug-icon ${className}`} onClick={onToggle} aria-label={light ? 'Dunklen Modus aktivieren' : 'Hellen Modus aktivieren'}>
            {light ? <IconMoon /> : <IconSun />}
        </button>
    )
}
