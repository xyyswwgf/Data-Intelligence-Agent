"""升级路径：已有部署执行新迁移后，管理员做过的选择不能被悄悄改掉。每个用例使用独立的临时数据库。"""

import uuid

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

from backend import migrations
from backend.tests.conftest import requires_db

pytestmark = requires_db


@pytest.fixture
def scratch_db(monkeypatch):
    """建一个空数据库，并让迁移器指向它；结束后删除。"""
    from backend.config import DATABASE_URL

    url = make_url(DATABASE_URL)
    name = f"{url.database}_mig_{uuid.uuid4().hex[:8]}"
    admin = create_engine(url.set(database="postgres"), isolation_level="AUTOCOMMIT")
    with admin.connect() as conn:
        conn.execute(text(f'CREATE DATABASE "{name}"'))
    scratch = create_engine(url.set(database=name))
    monkeypatch.setattr(migrations, "engine", scratch)
    yield scratch
    scratch.dispose()
    with admin.connect() as conn:
        conn.execute(text(f'DROP DATABASE "{name}" WITH (FORCE)'))
    admin.dispose()


def _migrate_to(monkeypatch, version: int) -> None:
    """把数据库迁移到某个旧版本，模拟升级前的部署。"""
    with monkeypatch.context() as m:
        m.setattr(migrations, "MIGRATIONS", [x for x in migrations.MIGRATIONS if x[0] <= version])
        migrations.run_migrations()


def _saved_pack(engine) -> str | None:
    with engine.connect() as conn:
        return conn.execute(text("SELECT value #>> '{}' FROM system_settings WHERE key = 'industry_pack'")).scalar()


def test_upgrade_keeps_saved_industry_pack(scratch_db, monkeypatch):
    _migrate_to(monkeypatch, 13)
    with scratch_db.begin() as conn:
        conn.execute(text("INSERT INTO system_settings (key, value) VALUES ('industry_pack', '\"retail_store\"')"))

    assert 14 in migrations.run_migrations()
    assert _saved_pack(scratch_db) == "retail_store"


def test_upgrade_without_saved_pack_stays_on_retail(scratch_db, monkeypatch):
    """从未在设置中选过行业包的老部署一直按门店零售运行，升级后仍然是门店零售。"""
    _migrate_to(monkeypatch, 13)
    assert _saved_pack(scratch_db) is None

    migrations.run_migrations()
    assert _saved_pack(scratch_db) == "retail_store"


def test_fresh_install_gets_default_industry_pack(scratch_db):
    migrations.run_migrations()
    assert _saved_pack(scratch_db) == "general_harness"


def test_upgrade_restricts_benchmark_tool_to_admins(scratch_db, monkeypatch):
    """第 14 号迁移已经执行过的部署：测速工具当时登记为所有人可用，升级后只有管理员可用。"""
    _migrate_to(monkeypatch, 14)
    with scratch_db.begin() as conn:
        conn.execute(text("UPDATE agent_tools SET min_role = 'viewer' WHERE name = 'benchmark_local_model'"))

    migrations.run_migrations()
    with scratch_db.connect() as conn:
        roles = dict(conn.execute(text("SELECT name, min_role FROM agent_tools WHERE name IN "
                                       "('benchmark_local_model', 'inspect_aibox_infra')")).all())
    assert roles == {"benchmark_local_model": "admin", "inspect_aibox_infra": "viewer"}
