FROM ghcr.io/astral-sh/uv:0.13 AS uv

FROM ghcr.io/sondreomar/splunk-devcontainer:10-slim

ENV UV_LINK_MODE=copy
# Let corepack fetch the yarn version without asking
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0

COPY --from=uv --chown=splunk: /uv /uvx /bin/

# A dev container: stay logged in to Splunk Web (default: logged out after an hour idle)
RUN mkdir -p "$SPLUNK_HOME/etc/system/local" \
    && printf '\n[general]\nsessionTimeout = 365d\n' >>"$SPLUNK_HOME/etc/system/local/server.conf" \
    && printf '\n[settings]\ntools.sessions.timeout = 525600\nui_inactivity_timeout = 0\n' >>"$SPLUNK_HOME/etc/system/local/web.conf"
