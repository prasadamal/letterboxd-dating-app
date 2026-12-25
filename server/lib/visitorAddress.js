import { BlockList, isIP, isIPv4, isIPv6 } from 'node:net'

// The host's own network: this machine and private addresses (Render's are 10.x.x.x).
const PRIVATE = ['127.0.0.0/8', '10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '169.254.0.0/16', '::1/128', 'fc00::/7', 'fe80::/10']
// Cloudflare's published addresses: https://www.cloudflare.com/ips-v4 and https://www.cloudflare.com/ips-v6
const CLOUDFLARE = [
  '173.245.48.0/20', '103.21.244.0/22', '103.22.200.0/22', '103.31.4.0/22', '141.101.64.0/18',
  '108.162.192.0/18', '190.93.240.0/20', '188.114.96.0/20', '197.234.240.0/22', '198.41.128.0/17',
  '162.158.0.0/15', '104.16.0.0/13', '104.24.0.0/14', '172.64.0.0/13', '131.0.72.0/22',
  '2400:cb00::/32', '2606:4700::/32', '2803:f800::/32', '2405:b500::/32', '2405:8100::/32',
  '2a06:98c0::/29', '2c0f:f248::/32'
]
// Inside that list, but a visitor: requests made by a program that anyone can run on Cloudflare (a Worker). It can
// write whatever it likes into the header before this address, a new visitor for every request.
// https://developers.cloudflare.com/fundamentals/reference/http-headers/#cf-connecting-ip-in-worker-subrequests
const WORKERS = ['2a06:98c0:3600::/48']

function addressList(ranges) {
  const list = new BlockList()
  for (const range of ranges) {
    const [start, bits] = range.split('/')
    list.addSubnet(start, Number(bits), isIPv6(start) ? 'ipv6' : 'ipv4')
  }
  return (address) => (isIPv4(address) ? list.check(address, 'ipv4') : isIPv6(address) && list.check(address, 'ipv6'))
}
const inProxyRange = addressList([...PRIVATE, ...CLOUDFLARE])
const isWorker = addressList(WORKERS)

/**
 * Express's "trust proxy" setting: which addresses are proxies and not visitors.
 *
 * On Render a request passes Cloudflare and then Render's own network, so X-Forwarded-For arrives as
 * "visitor, Cloudflare, 10.x.x.x". Trusting one proxy stopped at Render's internal address, so all
 * signed-out visitors counted as one and shared one allowance. Express reads the list from the right and
 * takes the first address that is not a proxy: the number of proxies doesn't matter, and an address that
 * a visitor writes into the header themselves is never reached.
 *
 * As a Supabase function, nothing reaches the worker except through Supabase's gateway, so the connection
 * itself (hop 0) is always a proxy: the runtime reports it as 0.0.0.0. The header needs visitorFromGateway, below.
 *
 * @param {number | undefined} proxies TRUST_PROXY: 0 means nothing stands in front of the server.
 */
export function trustedProxies(proxies, { isProduction = false, gatewayInFront = false } = {}) {
  const behindProxy = (proxies ?? (isProduction ? 1 : 0)) > 0
  return behindProxy && ((address, hop) => (gatewayInFront && hop === 0) || (inProxyRange(address) && !isWorker(address)))
}

/**
 * Middleware for the Supabase function: takes the visitor's address from the header that Cloudflare writes.
 *
 * Supabase passes on "visitor, visitor, its own machine", and that machine is an Amazon address when the function
 * runs near the visitor, so reading from the right would count everyone who comes through it as one person.
 * Cloudflare, in front of every Supabase project, puts the visitor in cf-connecting-ip and refuses a request that
 * brings its own (error 1000). Both seen on the live project on 25 Dec 2026; X-Real-IP, True-Client-IP and the
 * like come through as the visitor wrote them. Not for Render, where nothing says who wrote the header.
 */
export function visitorFromGateway(req, _res, next) {
  const visitor = req.headers['cf-connecting-ip']
  if (isIP(visitor)) req.headers['x-forwarded-for'] = visitor
  next()
}
