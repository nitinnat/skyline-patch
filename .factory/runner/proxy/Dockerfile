# The only ways out of the factory's internal networks: Squid, CONNECT to port 443 of an allowlisted host and nothing else
# (no plain HTTP is proxied). PROXY_ROLE picks the list: "agent" (Claude's API) or "github" (prepare and publish).
FROM alpine:3.22@sha256:49340b346798875b5592e5d420241f2f9cfba5f47e62ebb1446a1b34734e898f
RUN apk add --no-cache squid=6.12-r0
COPY squid.conf allowed-agent allowed-github /etc/squid/
USER squid
ENTRYPOINT ["sh", "-c", "test -f /etc/squid/allowed-$PROXY_ROLE && sed \"s#/etc/squid/allowed#/etc/squid/allowed-$PROXY_ROLE#\" /etc/squid/squid.conf >/tmp/squid.conf && exec squid -N -f /tmp/squid.conf"]
