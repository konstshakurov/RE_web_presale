import Modal from "../Modal";

interface Props {
  name: string; // имя кандидата
  busy: boolean;
  onClose: () => void;
  onDelete: () => void;
}

// Подтверждение удаления кандидата (FR-045, ФТ-5): «Да / Нет» в модальном окне.
// «Нет» оставляет данные нетронутыми; удаление - физическое (FR-045).
export default function ConfirmDelete({ name, busy, onClose, onDelete }: Props) {
  return (
    <Modal title="Удалить кандидата?" onClose={busy ? undefined : onClose}>
      <p>
        Кандидат «{name}» и связанные данные (CV, роли, заметка) будут удалены безвозвратно.
      </p>
      <div className="modal__actions">
        <button type="button" className="link--danger confirm-delete__yes" disabled={busy} onClick={onDelete}>
          Да
        </button>
        <button type="button" onClick={onClose} disabled={busy}>
          Нет
        </button>
      </div>
    </Modal>
  );
}
