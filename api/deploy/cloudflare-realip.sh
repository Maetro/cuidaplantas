#!/bin/sh
# Genera /etc/nginx/cloudflare-realip.conf con los rangos oficiales de Cloudflare.
# Solo se acepta CF-Connecting-IP si la conexión viene de Cloudflare; si no, nadie puede falsear su IP.
set -e
out=/etc/nginx/cloudflare-realip.conf
tmp=$(mktemp)
for f in ips-v4 ips-v6; do
  curl -fsS "https://www.cloudflare.com/$f" | sed -e '$a\' -e '/^$/d' -e 's/^/set_real_ip_from /' -e 's/$/;/' >> "$tmp"
done
echo 'real_ip_header CF-Connecting-IP;' >> "$tmp"
install -m 644 "$tmp" "$out" && rm -f "$tmp"
nginx -t
