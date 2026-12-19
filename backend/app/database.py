from sqlalchemy import create_engine, event
from sqlalchemy.orm import declarative_base, sessionmaker
from .config import settings

db_url = settings.resolved_database_url
is_sqlite = db_url.startswith("sqlite")
is_supabase = "supabase.co" in db_url.lower() or "supabase.com" in db_url.lower()

connect_args = {}
if is_sqlite:
    connect_args["check_same_thread"] = False
elif is_supabase and "sslmode=" not in db_url.lower():
    connect_args["sslmode"] = "require"

engine_kwargs = {
    "connect_args": connect_args,
    "pool_pre_ping": not is_sqlite,
}
if not is_sqlite:
    engine_kwargs["pool_recycle"] = 300
    engine_kwargs["pool_size"] = 5
    engine_kwargs["max_overflow"] = 5

engine = create_engine(db_url, **engine_kwargs)

if is_sqlite:
    @event.listens_for(engine, "connect")
    def _set_sqlite_pragma(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
