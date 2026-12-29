"""api: /health, старт (конфиг, пул app_db, логи, seed админов). Остальное добавляют Dev."""
from __future__ import annotations

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI

from .app_repo import AppRepo, create_pool
from .assign import build_assign
from .assign.router import router as assign_router
from .auth import Ldap3Adapter
from .auth import router as auth_router
from .auth.admin import router as admin_router
from .bootstrap import seed_admins
from .client_rules.factory import build_client_rules
from .client_rules.router import router as client_rules_router
from .config import load_settings
from .cv.backup_export import ExportManager
from .cv.backup_router import router as backup_router
from .cv.employees import router as cv_employees_router
from .cv.limits import CvLimits
from .cv.repo import CvRepo
from .cv.router import router as cv_router
from .cvtpl.repo import AppNeedSource, CvTplTemplateStore
from .cvtpl.router import router as cvtpl_router
from .cvtpl.service import CvTplService
from .jira_session import DisabledJiraSession, JiraClientSessionAdapter, JiraSessionService
from .llm_gateway.factory import build_llm
from .llm_gateway.router import router as llm_router
from .logging_setup import configure_logging
from .matching import build_matching
from .matching.router import router as matching_router
from .ros import AppRosSettings
from .ros import router as ros_router
from .secrets import SecretStore
from .status_groups.repo import StatusGroupRepo
from .status_groups.router import router as status_groups_router
from .sync.factory import build_sync_service, open_cv_pool
from .sync.rate_benchmark import router as rate_benchmark_router
from .sync.router import router as sync_router
from .validation import install_validation_handler, reject_nul

log = logging.getLogger(__name__)


def _build_jira_adapter(settings):
    """JiraAdapter, если задан JIRA_BASE_URL и доступен jira_client; иначе None (вход в Jira
    «не включён», вход в приложение работает)."""
    if not settings.jira_base_url:
        return None
    try:
        from .integrations.jira import JiraAdapter

        return JiraAdapter()
    except Exception as exc:  # noqa: BLE001 - нет пакета/ключа: не роняем приложение
        log.warning("Jira-адаптер не создан: %s", type(exc).__name__)
        return None


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    # ConfigError при пустом APP_DB_URL / APP_ENC_KEY останавливает запуск
    settings = load_settings()
    configure_logging(settings.secret_values())
    pool = create_pool(settings.app_db_url.reveal())
    pool.open(wait=True)
    repo = AppRepo(pool)
    app.state.settings = settings
    app.state.pool = pool
    app.state.repo = repo
    app.state.status_groups = StatusGroupRepo(pool)
    # без LDAP_URL приложение стартует, но /auth/login отвечает 503
    app.state.ldap = Ldap3Adapter.from_settings(settings) if settings.ldap_url else None
    jira_adapter = _build_jira_adapter(settings)
    app.state.jira = jira_adapter  # комментарий CV по шаблону (KON-80)
    app.state.jira_session = JiraSessionService(
        JiraClientSessionAdapter(jira_adapter) if jira_adapter else DisabledJiraSession(),
        SecretStore(repo, settings.enc_key_bytes(), settings.enc_key_id),
    )
    app.state.after_login_hooks = [app.state.jira_session.after_login_hook]
    seed_admins(repo, settings.admin_logins)
    cv_pool = open_cv_pool(settings)
    app.state.sync = build_sync_service(settings, pool, cv_pool, jira_adapter)
    # назначение и статус-действия в Jira (KON-43); без Jira запись недоступна
    app.state.assign = build_assign(
        jira_adapter, app.state.jira_session.get_user_jira_token, pool, cv_pool)
    # файлы CV: только пул cv_rw; лимит файла читается из app_db (app_setting)
    app.state.cv = CvRepo(cv_pool) if cv_pool is not None else None
    app.state.cv_limits = CvLimits(pool, settings.cv_max_file_mb)
    # экспорт архива сотрудников (BF-15, ADR-013): job в памяти api, файлы из cv_db
    app.state.backup_export = (
        ExportManager(app.state.cv) if app.state.cv is not None else None)
    app.state.backup_status_file = settings.backup_status_file
    # шлюз LLM (KON-37): обезличивание и постановка задач; вызовы LLM выполняет worker
    llm = build_llm(settings, pool, cv_pool, with_ner=True)
    app.state.llm_repo = llm.repo
    app.state.llm = llm.gateway
    app.state.llm_providers = llm.providers
    app.state.llm_dictionary = llm.dictionary
    # сопоставление и навыки CV (KON-38): задачи ставятся через шлюз, результат собирает worker
    app.state.matching = build_matching(pool, cv_pool, llm.gateway)
    # параметры модели ROS (FR-041, Dev-53): чтение при каждом открытии окна ROS, запись - админ
    app.state.ros = AppRosSettings(pool)
    # CV по шаблону клиента (FR-017, KON-80): контекст, генерация через шлюз, файл результата
    app.state.cvtpl = CvTplService(
        llm.gateway, app.state.cv, AppNeedSource(pool),
        limit_mb=CvLimits(pool, settings.cv_max_file_mb).max_mb(),
        templates=CvTplTemplateStore(pool))
    # тезисы правил клиента из комментариев эпика (KON-160): кэш по хешу, ленивый пересчёт
    app.state.client_rules = build_client_rules(
        pool, llm.gateway, sync_repo=app.state.sync.repo,
        jira_base_url=settings.jira_base_url)
    try:
        yield
    finally:
        if cv_pool is not None:
            cv_pool.close()
        pool.close()


# reject_nul: NUL в query/path/теле - 422, а не psycopg.DataError -> 500 (KON-76)
app = FastAPI(title="re_web_presale api", lifespan=lifespan, dependencies=[Depends(reject_nul)])
install_validation_handler(app)  # 422 без введённых значений (KON-68)


app.include_router(auth_router)
app.include_router(admin_router)
app.include_router(status_groups_router)
app.include_router(sync_router)
app.include_router(rate_benchmark_router)
app.include_router(client_rules_router)
app.include_router(cv_router)
app.include_router(cv_employees_router)
app.include_router(backup_router)
app.include_router(cvtpl_router)
app.include_router(llm_router)
app.include_router(matching_router)
app.include_router(assign_router)
app.include_router(ros_router)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
