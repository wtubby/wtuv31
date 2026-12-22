/** 操作日志变更内容解析工具（日志页与操作日志面板共用） */

export function isDiffEntry(
  value: unknown,
): value is { from?: unknown; to?: unknown } {
  return (
    Boolean(value) &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    (Object.hasOwn(value as object, 'from') ||
      Object.hasOwn(value as object, 'to'))
  );
}

export function isNestedPermissionEntry(key: string, value: unknown): boolean {
  if (
    key !== 'permissions' ||
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value)
  ) {
    return false;
  }
  return Object.values(value as Record<string, unknown>).some((item) =>
    isDiffEntry(item),
  );
}

/** 原始变更内容格式化：字符串尝试解析为 JSON 缩进展示，解析失败原样返回 */
export function formatChanges(changes: unknown): string {
  if (changes === null || changes === undefined || changes === '') {
    return '-';
  }
  if (typeof changes === 'string') {
    try {
      return JSON.stringify(JSON.parse(changes), null, 2);
    } catch {
      return changes;
    }
  }
  return JSON.stringify(changes, null, 2);
}
