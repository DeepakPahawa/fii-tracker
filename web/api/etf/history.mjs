import { historyHandler } from '../../etf-proxy/history.mjs';

export default function handler(req, res) {
  return historyHandler(req, res);
}
