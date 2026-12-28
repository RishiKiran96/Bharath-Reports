#!/bin/sh
set -eu
: "${DB_IP:?Database address required}"
gateway=$(ip -4 route show default | awk 'NR==1{print $3}')
[ -n "$gateway" ]
UMAMI_IP="${UMAMI_IP:-}"

# The application shares this namespace but has no NET_ADMIN capability.
iptables -P OUTPUT DROP
iptables -P INPUT DROP
iptables -N BR_EGRESS 2>/dev/null || iptables -F BR_EGRESS
iptables -N BR_INGRESS 2>/dev/null || iptables -F BR_INGRESS
iptables -A BR_EGRESS -o lo -j ACCEPT
iptables -A BR_EGRESS -m conntrack --ctstate ESTABLISHED,RELATED -j ACCEPT
iptables -A BR_EGRESS -d "$DB_IP" -p tcp --dport 5432 -j ACCEPT
# Self-hosted Umami collection endpoint over the internal database network.
if [ -n "$UMAMI_IP" ]; then
  iptables -A BR_EGRESS -d "$UMAMI_IP" -p tcp --dport 3000 -j ACCEPT
fi
# Block private, link-local, shared ISP and special-use IPv4 ranges.
for range in 0.0.0.0/8 10.0.0.0/8 100.64.0.0/10 127.0.0.0/8 169.254.0.0/16 172.16.0.0/12 192.0.0.0/24 192.168.0.0/16 198.18.0.0/15 224.0.0.0/4 240.0.0.0/4; do
  iptables -A BR_EGRESS -d "$range" -j REJECT
done
iptables -A BR_EGRESS -p tcp --dport 443 -j ACCEPT
iptables -A BR_EGRESS -j REJECT
iptables -A BR_INGRESS -i lo -j ACCEPT
iptables -A BR_INGRESS -m conntrack --ctstate ESTABLISHED,RELATED -j ACCEPT
iptables -A BR_INGRESS -s "$gateway" -p tcp --dport 4101 -j ACCEPT
iptables -A BR_INGRESS -j DROP
iptables -C OUTPUT -j BR_EGRESS 2>/dev/null || iptables -I OUTPUT 1 -j BR_EGRESS
iptables -C INPUT -j BR_INGRESS 2>/dev/null || iptables -I INPUT 1 -j BR_INGRESS
# IPv6 is disabled by the network namespace sysctl.
exec sleep infinity
