import { Icon, type IconName } from './Icon';
import Cassetta from './Cassetta';

// Pagina vuota gentile: un disegno, un titolo e una frase.
export default function Empty({ icon, title, text, figure }: { icon: IconName; title: string; text?: string; figure?: boolean }) {
  return (
    <div className="empty">
      {figure
        ? <Cassetta label="Una cassetta della posta vuota" />
        : <div className="empty-ic" aria-hidden="true"><Icon name={icon} size={30} stroke={2.2} /></div>}
      <h3>{title}</h3>
      {text && <p>{text}</p>}
    </div>
  );
}
