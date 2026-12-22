// Cloudflare's published addresses: https://www.cloudflare.com/ips-v4 and https://www.cloudflare.com/ips-v6
const CLOUDFLARE = [
  '173.245.48.0/20', '103.21.244.0/22', '103.22.200.0/22', '103.31.4.0/22', '141.101.64.0/18',
  '108.162.192.0/18', '190.93.240.0/20', '188.114.96.0/20', '197.234.240.0/22', '198.41.128.0/17',
  '162.158.0.0/15', '104.16.0.0/13', '104.24.0.0/14', '172.64.0.0/13', '131.0.72.0/22',
  '2400:cb00::/32', '2606:4700::/32', '2803:f800::/32', '2405:b500::/32', '2405:8100::/32',
  '2a06:98c0::/29', '2c0f:f248::/32'
]

/**
 * Express's "trust proxy" setting: which addresses are proxies and not visitors.
 *
 * On Render a request passes Cloudflare and then Render's own network, so X-Forwarded-For arrives as
 * "visitor, Cloudflare, 10.x.x.x". Trusting one proxy stopped at Render's internal address, so all
 * signed-out visitors counted as one and shared one allowance. Express reads the list from the right and
 * takes the first address that is not a proxy: the number of proxies doesn't matter, and an address that
 * a visitor writes into the header themselves is never reached.
 *
 * @param {number | undefined} proxies TRUST_PROXY: 0 means nothing stands in front of the server.
 */
export function trustedProxies(proxies, { isProduction = false } = {}) {
  const behindProxy = (proxies ?? (isProduction ? 1 : 0)) > 0
  return behindProxy ? ['loopback', 'linklocal', 'uniquelocal', ...CLOUDFLARE] : false
}
