FROM ghcr.io/astral-sh/uv:0.13 AS uv

FROM ghcr.io/sondreomar/splunk-devcontainer:10-slim

ENV UV_LINK_MODE=copy
# Let corepack fetch the yarn version without asking
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0

COPY --from=uv --chown=splunk: /uv /uvx /bin/
