import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";

import { ApiError, api } from "../../api/client";
import type { AdminUser } from "../../api/types";
import { formatDateTime } from "../../lib/needs";
import DropdownSelect from "../DropdownSelect";
import Modal from "../Modal";

function errText(e: unknown): string {
  return e instanceof ApiError ? e.message : "Не удалось выполнить действие";
}

// Список допущенных (FR-021, UC-006): добавление, отзыв и возврат доступа. 401 уводит на вход
// (обработчик клиента); сообщения сервера (последний админ) показываются как есть.
export default function AccessTab() {
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);
  const [confirm, setConfirm] = useState<AdminUser | null>(null);

  const load = useCallback(async () => {
    try {
      const list = await api.adminUsers();
      if (!Array.isArray(list)) throw new Error("bad response");
      setUsers(list);
      setError("");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Не удалось загрузить список допущенных");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div>
      {/* Раунд 1 (KON-168): кнопка «Добавить» непосредственно над таблицей, без панели-тулбара */}
      <div className="access-add">
        <button type="button" className="primary" onClick={() => setAdding(true)}>
          Добавить
        </button>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {users === null && !error && <p className="muted">Загрузка…</p>}
      {users && (
        <table className="needs needs--access">
          <thead>
            <tr>
              <th>Логин</th>
              <th>Роль</th>
              <th>Статус</th>
              <th>Добавлен</th>
              <th>Изменён</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.login}>
                <td>{u.login}</td>
                <td>{u.role === "admin" ? "Администратор" : "Пользователь"}</td>
                <td>
                  {/* Облачка-статусы (KON-168): «Допущен» - зелёная пастель, «Отозван» - нейтральный тон */}
                  {u.active ? <span className="status status--ok">Допущен</span> : <span className="status">Отозван</span>}
                </td>
                <td>{formatDateTime(u.created_at)}</td>
                <td>{formatDateTime(u.updated_at)}</td>
                <td>
                  <button type="button" className="link" onClick={() => setConfirm(u)}>
                    {u.active ? "Отозвать" : "Вернуть доступ"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {users && <p className="muted access-note">Последнего администратора отозвать нельзя — сервер откажет с пояснением.</p>}
      {adding && (
        <AddUserDialog
          onClose={() => setAdding(false)}
          onDone={() => {
            setAdding(false);
            void load();
          }}
        />
      )}
      {confirm && (
        <ConfirmDialog
          user={confirm}
          onClose={() => setConfirm(null)}
          onDone={() => {
            setConfirm(null);
            void load();
          }}
        />
      )}
    </div>
  );
}

function AddUserDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [login, setLogin] = useState("");
  const [role, setRole] = useState<"user" | "admin">("user");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const u = await api.addUser(login.trim());
      if (role !== u.role) await api.patchUser(u.login, { role });
      onDone();
    } catch (err) {
      setError(errText(err));
      setBusy(false);
    }
  }

  return (
    <Modal title="Добавить пользователя" size="adduser" onClose={onClose}>
      <form className="modal__form" onSubmit={(e) => void onSubmit(e)}>
        <div className="field">
          <label htmlFor="au-login">Логин</label>
          <input id="au-login" value={login} maxLength={128} required onChange={(e) => setLogin(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="au-role">Роль</label>
          <DropdownSelect
            id="au-role"
            ariaLabel="Роль"
            value={role}
            size="34"
            width="100%"
            options={[
              { value: "user", label: "Пользователь" },
              { value: "admin", label: "Администратор" },
            ]}
            onChange={(v) => setRole(v as "user" | "admin")}
          />
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="modal__actions">
          <button type="submit" className="primary" disabled={busy}>
            Добавить
          </button>
          <button type="button" onClick={onClose}>
            Отмена
          </button>
        </div>
      </form>
    </Modal>
  );
}

function ConfirmDialog({
  user,
  onClose,
  onDone,
}: {
  user: AdminUser;
  onClose: () => void;
  onDone: () => void;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const revoke = user.active;

  async function run() {
    setBusy(true);
    setError("");
    try {
      await api.patchUser(user.login, { active: !revoke });
      onDone();
    } catch (err) {
      setError(errText(err)); // «нельзя отозвать последнего администратора» - как есть
      setBusy(false);
    }
  }

  return (
    <Modal title={revoke ? "Отозвать доступ" : "Вернуть доступ"} onClose={onClose}>
      <p>
        {revoke
          ? `Отозвать доступ у ${user.login}? Все его сессии завершатся сразу.`
          : `Вернуть доступ пользователю ${user.login}?`}
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="modal__actions">
        <button type="button" className="primary" disabled={busy} onClick={() => void run()}>
          Подтвердить
        </button>
        <button type="button" onClick={onClose}>
          Отмена
        </button>
      </div>
    </Modal>
  );
}
