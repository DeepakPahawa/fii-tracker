import { etfHandler } from '../../etf-proxy/nseEtf.mjs';

export default function handler(req, res) {
  return etfHandler(req, res);
}
