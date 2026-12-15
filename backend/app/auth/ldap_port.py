"""Порт LDAP: проверка пары логин/пароль. Детали сервера наружу не раскрываются."""
from __future__ import annotations

from dataclasses import dataclass
from typing import Protocol


class LdapUnavailable(RuntimeError):
    """Сервер LDAP недоступен, таймаут или сбой протокола. Текст без деталей сервера."""


@dataclass(frozen=True)
class LdapProfile:
    """Данные записи пользователя после bind: ФИО (cn; при отсутствии - логин) и mail."""

    full_name: str
    mail: str = ""


class LdapPort(Protocol):
    def authenticate(self, login: str, password: str) -> bool:
        """True, если пользователь найден фильтром и bind с его паролем успешен.

        Неверный пароль, неизвестный логин и пустой пароль дают False (не различаются).
        Недоступность сервера -> ``LdapUnavailable``. Пароль нигде не сохраняется.
        """
        ...

    def login_exists(self, login: str) -> bool:
        """True - логин существует в LDAP; False - не найден (CR-028, FR-021 v1.1).

        Проверка без пароля пользователя: анонимно или служебной учёткой. Сервер
        недоступен, таймаут или отклонённый bind проверки -> ``LdapUnavailable``:
        сохранять логин без проверки нельзя (инцидент 14.12.2026).
        """
        ...


def normalize_login(raw: str) -> str:
    """Логин в нижний регистр без пробелов по краям (app_user.ldap_login — lower)."""
    return raw.strip().lower()
