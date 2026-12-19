import { openAttachment } from './lib/attachments';

export function AttachmentLink({ path, name }: { path: string | null; name: string | null }) {
  if (!path) return null;
  return (
    <button className="attach" onClick={() => openAttachment(path)}>
      <span aria-hidden="true">📄</span> {name || 'Allegato PDF'}
    </button>
  );
}
