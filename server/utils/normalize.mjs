/**
 * 后端通用纯函数集合：零依赖、不触碰数据库，可被 node:test 直接单测。
 * 涉及 SQL 执行或请求上下文的逻辑留在各自模块内，此处只放值处理。
 */

/**
 * 将用户输入包装为 LIKE 的模糊匹配参数，并转义 SQL LIKE 通配符。
 * 不转义时输入单个 % 即可匹配全表，_ 会误命中任意单字符。
 */
export function escapeLikeKeyword(keyword) {
  const text = String(keyword ?? '').trim();
  if (!text) return '';
  // 必须先转义反斜杠：否则后续产出的 \% \_ 会被二次转义成字面反斜杠
  const escaped = text
    .replace(/\\/g, '\\\\')
    .replace(/%/g, '\\%')
    .replace(/_/g, '\\_');
  return `%${escaped}%`;
}
