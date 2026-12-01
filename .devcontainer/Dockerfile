FROM ghcr.io/astral-sh/uv:0.13 AS uv

FROM ghcr.io/sondreomar/splunk-devcontainer:10-slim

ENV UV_LINK_MODE=copy

COPY --from=uv --chown=splunk: /uv /uvx /bin/
