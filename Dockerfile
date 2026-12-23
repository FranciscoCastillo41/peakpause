FROM ghcr.io/astral-sh/uv:python3.13-trixie-slim
WORKDIR /app
ENV UV_LINK_MODE=copy UV_COMPILE_BYTECODE=1
COPY forecast/pyproject.toml forecast/uv.lock ./
RUN uv sync --locked --no-dev --no-install-project
COPY forecast/src ./src
RUN uv sync --locked --no-dev --no-editable
USER 1000:1000
ENTRYPOINT ["/app/.venv/bin/peakcall"]
