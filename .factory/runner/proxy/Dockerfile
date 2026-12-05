# The only way out of the factory's sealed network: an HTTP proxy that lets through the hosts in `filter` and nothing else.
FROM alpine:3.22
RUN apk add --no-cache tinyproxy
COPY tinyproxy.conf filter /etc/tinyproxy/
USER nobody
ENTRYPOINT ["tinyproxy", "-d", "-c", "/etc/tinyproxy/tinyproxy.conf"]
