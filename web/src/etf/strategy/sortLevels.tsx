// Column sorting: the chosen column decides the order; any `levels` listed before it only order rows that tie.
export interface SortLevel<K extends string> {
  key: K;
  desc: boolean;
}

type Value = number | string | null;

/** Comparator: the last level is the primary key, earlier levels break its ties; missing values (null) always sink to the bottom. */
export function multiSort<T, K extends string>(items: T[], levels: SortLevel<K>[], get: (item: T, key: K) => Value): T[] {
  return [...items].sort((a, b) => {
    for (let i = levels.length - 1; i >= 0; i--) {
      const { key, desc } = levels[i];
      const x = get(a, key);
      const y = get(b, key);
      if (x == null || y == null) {
        if (x == null && y == null) continue;
        return x == null ? 1 : -1;
      }
      const c = typeof x === 'string' ? x.localeCompare(String(y)) : x - (y as number);
      if (c) return desc ? -c : c;
    }
    return 0;
  });
}

/** Header click: sort by `key` alone (flip direction when it is already the sort). */
export function promote<K extends string>(levels: SortLevel<K>[], key: K, defaultDesc = true): SortLevel<K>[] {
  const cur = levels[0];
  return [{ key, desc: cur?.key === key ? !cur.desc : defaultDesc }];
}
