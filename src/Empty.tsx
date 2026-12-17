import { Icon, type IconName } from './Icon';

// Pagina vuota gentile: un disegno, un titolo e una frase.
export default function Empty({ icon, title, text }: { icon: IconName; title: string; text?: string }) {
  return (
    <div className="empty">
      <div className="empty-ic" aria-hidden="true"><Icon name={icon} size={30} stroke={2.2} /></div>
      <h3>{title}</h3>
      {text && <p>{text}</p>}
    </div>
  );
}
