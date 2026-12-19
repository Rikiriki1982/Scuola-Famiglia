import { openAttachment } from './lib/attachments';
import { Icon } from './Icon';

export function AttachmentLink({ path, name }: { path: string | null; name: string | null }) {
  if (!path) return null;
  return (
    <button className="attach" onClick={() => openAttachment(path)}>
      <Icon name="file" size={18} /> {name || 'Allegato PDF'}
    </button>
  );
}
